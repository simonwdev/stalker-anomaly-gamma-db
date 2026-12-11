# Trending lives in the presence Durable Object, not Analytics Engine

Trending (Item Views over the last 60 minutes, refreshed to clients within ~10 seconds) is counted inside the existing global `PresenceDO`, in its SQLite storage, with Item Views arriving over the presence WebSocket. We chose this because the site runs on the Cloudflare Workers Free plan and needs a seconds-fresh list pushed to connected clients, which the presence socket already does.

## Considered Options

- **Workers Analytics Engine**: Cloudflare doesn't document how long a write takes to become queryable. Querying needs an API token or a binding that isn't documented for Pages, and the Free plan allows 10k read queries/day. All of that fits historical stats, not a list refreshed every ~10 seconds.
- **In-memory counts in the Durable Object**: the Object hibernates after ~10 seconds without events, and hibernation wipes memory, so counts would vanish whenever the site goes quiet. Each Item View is written to a 5-minute bucket row instead.
- **HTTP beacon per Item View**: each one costs a Pages Functions request (from the shared 100k/day Workers quota) plus a Durable Object request. Incoming WebSocket messages are billed at 20:1 and add no Functions requests.

## Consequences

- Each Item View costs about one SQLite row written. The Free plan allows 100k rows written/day across the Object. Going over makes writes fail until 00:00 UTC, and that would also take down the online counter and its history. So the Object counts its own rows written per UTC day and stops recording Item Views at a soft cap (~60k), freezing Trending rather than risking the counter.
- Refreshes come from one-shot alarms, never timers (which stop hibernation) or a recurring alarm. An alarm costs one request plus one row written.
