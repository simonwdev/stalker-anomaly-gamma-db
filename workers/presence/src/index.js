import { DurableObject } from "cloudflare:workers";

const PRESENCE_KEY = "global";

// Minimum gap between fan-out broadcasts. Timestamp-based rather than a
// setTimeout, because pending timers block hibernation (and would burn the
// free-plan duration allowance).
const BROADCAST_MIN_INTERVAL_MS = 2000;

// Close codes that represent an ordinary disconnect and aren't worth logging.
const NORMAL_CLOSE_CODES = new Set([1000, 1001, 1005]);

// Online history: peak open-socket count per 15-minute slot, kept for 7 days.
// Stored as one JSON row so a wake from hibernation costs a single row read.
// Written only when a slot's peak rises or a new slot starts, piggybacking on
// connect/close events that already wake the object (no timers or alarms).
const SLOT_MS = 15 * 60_000;
const RETAIN_MS = 7 * 24 * 60 * 60_000;
const HISTORY_KEY = "history";

// Per-page presence: clients report the pages their tabs are on, so a page can
// show how many others are reading it. A socket is one browser (the client
// elects a single leader tab), so one person with four tabs counts once.
const KEY_PATTERN = /^(?:view|item):[A-Za-z0-9/_.-]{1,72}$/;
const MAX_KEYS_PER_SOCKET = 8;
// Accepted location updates per socket. An honest client sends far fewer — it
// caps itself — so this only bounds a buggy or hostile one. It cannot save
// quota: a message is billed on delivery whether or not it is processed. Only
// closing the socket stops a client that will not stop sending, hence the
// separate, higher abuse limit.
const MAX_UPDATES_PER_SOCKET = 8;
const ABUSE_LIMIT = 64;
const MIN_UPDATE_INTERVAL_MS = 1000;
const MAX_MESSAGE_LENGTH = 512;
// A page is published only once this many sockets report it, so a lone visitor
// is never told "1 other person is here" — which would be either themselves or
// a stranger on an otherwise empty page.
const MIN_KEY_COUNT = 2;
const MAX_PUBLISHED_KEYS = 50;

// Drops anything unparseable, over-long or duplicated, and sorts so two equal
// sets compare equal.
function normalizeKeys(value) {
    if (!Array.isArray(value)) return [];
    const keys = [];
    for (const key of value) {
        if (typeof key !== "string" || !KEY_PATTERN.test(key)) continue;
        if (keys.includes(key)) continue;
        keys.push(key);
        if (keys.length === MAX_KEYS_PER_SOCKET) break;
    }
    return keys.sort();
}

function sameKeys(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return false;
    }
    return true;
}

export class PresenceDO extends DurableObject {
    constructor(ctx, env) {
        super(ctx, env);
        // The constructor also runs when waking from hibernation, but then the
        // sockets are still attached. Zero sockets means a genuine cold start
        // (first start, or a restart that terminated every connection).
        if (this.ctx.getWebSockets().length === 0) {
            console.warn("presence DO cold start");
        }
        this.lastBroadcast = 0;
        this.history = null;
        // key -> number of open sockets reporting it. Null means "rebuild from
        // the sockets' attachments", which is the state after a hibernation
        // wake and after any close.
        this.here = null;
        // Per-socket rate limiting. In memory only: losing it on a wake costs
        // at most one extra accepted update per socket.
        this.lastUpdateAt = new WeakMap();
        this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
    }

    loadHistory() {
        if (this.history) return this.history;
        let history = { slots: [], record: null };
        try {
            const row = this.ctx.storage.sql.exec("SELECT v FROM kv WHERE k = ?", HISTORY_KEY).toArray()[0];
            if (row) history = JSON.parse(row.v);
        } catch (err) {
            console.error("presence history load failed", { message: err?.message });
        }
        this.history = history;
        return history;
    }

    recordSample(count) {
        const history = this.loadHistory();
        const now = Date.now();
        const slot = Math.floor(now / SLOT_MS) * SLOT_MS;
        const last = history.slots[history.slots.length - 1];
        let changed = false;

        if (!last || last[0] !== slot) {
            history.slots.push([slot, count]);
            const cutoff = slot - RETAIN_MS;
            while (history.slots.length && history.slots[0][0] < cutoff) history.slots.shift();
            changed = true;
        } else if (count > last[1]) {
            last[1] = count;
            changed = true;
        }
        if (!history.record || count > history.record.peak) {
            history.record = { peak: count, at: now };
            changed = true;
        }

        if (!changed) return;
        try {
            this.ctx.storage.sql.exec(
                "INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v",
                HISTORY_KEY,
                JSON.stringify(history),
            );
        } catch (err) {
            console.error("presence history write failed", { message: err?.message });
        }
    }

    async fetch(request) {
        const upgrade = request.headers.get("Upgrade");
        if (upgrade !== "websocket") {
            return new Response("Expected websocket", { status: 426 });
        }

        const pair = new WebSocketPair();
        const [client, server] = Object.values(pair);

        this.ctx.acceptWebSocket(server);

        const count = this.openCount();
        this.recordSample(count);
        const history = this.loadHistory();
        server.send(JSON.stringify(this.countPayload(count)));
        server.send(JSON.stringify({
            type: "history",
            now: Date.now(),
            slotMs: SLOT_MS,
            points: history.slots,
            record: history.record,
        }));
        this.maybeBroadcast();

        return new Response(null, { status: 101, webSocket: client });
    }

    webSocketClose(ws, code, reason, wasClean) {
        if (!NORMAL_CLOSE_CODES.has(code)) {
            console.log("presence ws abnormal close", { code, reason, wasClean });
        }
        try {
            ws.close(code, reason);
        } catch {}
        // Rebuild rather than subtract this socket's keys: during close it may
        // already be CLOSING, in which case a rebuild has excluded it and
        // subtracting again would undercount.
        this.here = null;
        this.recordSample(this.openCount());
        this.maybeBroadcast();
    }

    webSocketError(ws, error) {
        console.error("presence ws error", { message: error?.message });
        this.here = null;
        this.maybeBroadcast();
    }

    // Reports which pages this socket's tabs are on, as a full replacement for
    // its previous set. Idempotent by design: a dropped message self-heals on
    // the next report, and a reconnect re-establishes the truth in one message,
    // with no enter/leave pairs to get out of step.
    webSocketMessage(ws, message) {
        if (typeof message !== "string" || message.length > MAX_MESSAGE_LENGTH) return;

        const state = this.stateOf(ws);
        const received = state.received + 1;
        if (received > ABUSE_LIMIT) {
            try {
                ws.close(1008, "too many updates");
            } catch {}
            return;
        }

        let body = null;
        try {
            body = JSON.parse(message);
        } catch {}

        const now = Date.now();
        const stale = now - (this.lastUpdateAt.get(ws) || 0) < MIN_UPDATE_INTERVAL_MS;
        if (!body || body.type !== "where" || state.updates >= MAX_UPDATES_PER_SOCKET || stale) {
            this.storeState(ws, state.keys, state.updates, received);
            return;
        }

        const keys = normalizeKeys(body.keys);
        if (sameKeys(keys, state.keys)) {
            this.storeState(ws, state.keys, state.updates, received);
            return;
        }

        const here = this.ensureHere();
        for (const key of state.keys) {
            const n = (here.get(key) || 0) - 1;
            if (n > 0) here.set(key, n);
            else here.delete(key);
        }
        for (const key of keys) here.set(key, (here.get(key) || 0) + 1);

        this.lastUpdateAt.set(ws, now);
        this.storeState(ws, keys, state.updates + 1, received);
        this.maybeBroadcast();
    }

    stateOf(ws) {
        try {
            const state = ws.deserializeAttachment();
            if (state && Array.isArray(state.keys)) {
                return { keys: state.keys, updates: state.updates || 0, received: state.received || 0 };
            }
        } catch {}
        return { keys: [], updates: 0, received: 0 };
    }

    storeState(ws, keys, updates, received) {
        try {
            ws.serializeAttachment({ keys, updates, received });
        } catch {}
    }

    // Attachments survive hibernation, so the map can always be rebuilt from
    // them. CLOSING sockets are skipped for the same reason openCount() skips
    // them: getWebSockets() can still return a socket whose close handshake has
    // not finished, and this deployment's compatibility date predates the
    // runtime's automatic close reply.
    ensureHere() {
        if (this.here) return this.here;
        const here = new Map();
        for (const ws of this.ctx.getWebSockets()) {
            if (ws.readyState !== WebSocket.OPEN) continue;
            for (const key of this.stateOf(ws).keys) {
                here.set(key, (here.get(key) || 0) + 1);
            }
        }
        this.here = here;
        return here;
    }

    hereSnapshot() {
        const here = this.ensureHere();
        let rows = null;
        for (const [key, n] of here) {
            if (n < MIN_KEY_COUNT) continue;
            (rows ??= []).push([key, n]);
        }
        if (!rows) return null;
        if (rows.length > MAX_PUBLISHED_KEYS) {
            rows.sort((a, b) => b[1] - a[1]);
            rows.length = MAX_PUBLISHED_KEYS;
        }
        return Object.fromEntries(rows);
    }

    // Page counts ride the existing count message: outgoing messages are not
    // billed, and one shared string still serves every socket.
    countPayload(count) {
        const payload = { type: "count", value: count };
        const here = this.hereSnapshot();
        if (here) payload.here = here;
        return payload;
    }

    openCount() {
        let n = 0;
        for (const ws of this.ctx.getWebSockets()) {
            if (ws.readyState === WebSocket.OPEN) n++;
        }
        return n;
    }

    // Skips the fan-out if one went out recently. Counts may lag briefly after
    // a burst until the next connect/close; new sockets always get an exact
    // count on connect.
    maybeBroadcast() {
        const now = Date.now();
        if (now - this.lastBroadcast < BROADCAST_MIN_INTERVAL_MS) return;
        this.lastBroadcast = now;
        this.broadcast(this.openCount());
    }

    broadcast(count) {
        const msg = JSON.stringify(this.countPayload(count));
        for (const ws of this.ctx.getWebSockets()) {
            if (ws.readyState !== WebSocket.OPEN) continue;
            try {
                ws.send(msg);
            } catch {}
        }
    }
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        if (url.pathname !== "/presence") {
            return new Response("Not found", { status: 404 });
        }
        const id = env.PRESENCE.idFromName(PRESENCE_KEY);
        const stub = env.PRESENCE.get(id);
        return stub.fetch(request);
    },
};
