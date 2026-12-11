---
title: Trending and Viewing Now
status: ready-for-agent
adr: docs/adr/0001-trending-in-presence-durable-object.md
glossary: GLOSSARY.md
---

# Trending and Viewing Now

## Problem Statement

As the site owner, I have no idea which weapons and items people actually look at. Visitors can't tell either. The site already shows how many stalkers are online, but nothing about what they're browsing. I'd like to surface what's popular right now, so the site feels alive and visitors find interesting gear faster. I don't want to bring in analytics or store anything that identifies a person, and it has to stay inside the Cloudflare Workers Free plan without risking the online counter.

## Solution

There are two live signals. Both are built on the existing presence connection.

- **Trending**: a top-10 list, in the online-counter popover, of the **Items** in the current **Pack** with the most **Item Views** in the last 60 minutes (the **Trending Window**). It refreshes within about 10 seconds. Clicking a row opens that Item.
- **Viewing Now**: a badge in an Item's detail view showing how many **Visitors** have it open right now. It reads "You + N other stalkers viewing".

Neither signal shows a count below the **Visibility Floor** of 2 distinct Visitors. Only anonymous counts per Item are kept, and nothing about who viewed what. A flag in the presence config file can switch Trending off without touching the online counter.

## User Stories

1. As a visitor, I want to see which Items are Trending in my current Pack, so that I can find gear other stalkers find interesting.
2. As a visitor, I want Trending to reflect roughly the last hour, so that it feels current rather than an all-time ranking.
3. As a visitor, I want Trending to update within about 10 seconds of other people's browsing, so that it feels live.
4. As a visitor, I want each Trending row to show the Item's icon, name in my current language, category and view count, so that I can recognise it at a glance.
5. As a visitor, I want to click a Trending row to open that Item's detail view, so that I can go straight to it.
6. As a visitor, I want Trending to show only Items from the Pack I'm browsing, so that I'm not shown Items that don't exist in my Pack.
7. As a visitor switching Packs, I want Trending to switch to the new Pack's list immediately, so that I don't have to wait for a refresh.
8. As a visitor, I want Trending to show at most 10 Items, so that the popover stays compact.
9. As a visitor at a quiet hour, I want an in-world empty state ("No signal traffic in the last hour") instead of an empty or missing section, so that I understand nothing is broken.
10. As a Russian-speaking visitor, I want the Trending and Viewing Now text in Russian, so that the feature matches the rest of the site.
11. As a visitor viewing an Item, I want to see "You + N other stalkers viewing" when others have it open too, so that I know I'm not alone.
12. As a visitor viewing an Item nobody else has open, I want no badge, so that the UI doesn't show a meaningless "only you".
13. As a visitor, I want my own browsing never to be identifiable to others, so that I'm comfortable using the site. No count below 2 Visitors is ever shown.
14. As a visitor with several tabs open, I want my browser to count as one Visitor, so that I don't inflate Trending or Viewing Now by accident.
15. As a visitor who reopens the same Item many times within an hour, I want it to count as one Item View, so that my repeated clicks don't skew Trending.
16. As a visitor hovering over Items, I want hover previews not to count as Item Views, so that Trending reflects deliberate interest.
17. As a visitor arriving through a shared `#<item>` link, I want that open to count as an Item View, so that shared links contribute like clicks do.
18. As a visitor using Back/Forward between Items, I want those opens to count as Item Views, so that every way of opening an Item behaves the same.
19. As a visitor browsing many Items in one long session, I want every new Item I open to keep counting, so that long sessions aren't silently ignored after a few Items.
20. As a visitor whose connection drops and comes back, I want the Item I have open to be counted again once reconnected, so that Viewing Now stays accurate.
21. As a visitor in a background tab, I want the Item open in that tab to still count for Viewing Now through my browser's connection, so that my browser's state is reported as a whole.
22. As the site owner, I want Trending kept separately per Pack, so that GAMMA 0.9.5 and Anomaly 1.5.3 stats don't mix even when Items share a section name.
23. As the site owner, I want Trending to survive the presence Object hibernating, being evicted, or being redeployed, so that the list doesn't reset whenever the site goes quiet for a few seconds.
24. As the site owner on the Free plan, I want recording of Item Views to stop for the rest of the UTC day once a soft budget is reached, so that the online counter and its history never fail because Trending used up the daily write allowance.
25. As the site owner, I want Trending to freeze rather than vanish when the budget guard trips, so that visitors still see a reasonable list.
26. As the site owner, I want to turn Trending off from the presence config file without redeploying the Worker or losing the online counter, so that I can react quickly to abuse or cost problems.
27. As the site owner, I want no IP addresses, user identifiers or per-person histories stored, so that I don't need a privacy policy for this feature.
28. As the site owner, I want the per-connection rate limits to survive hibernation, so that a client can't get around them by waiting for the Object to sleep.
29. As the site owner, I want misbehaving clients that flood messages to be disconnected, so that one bad client can't burn the daily request allowance.
30. As the site owner, I want the server to do no work and arm no alarms while nothing is happening, so that idle hours cost nothing.
31. As the site owner, I want Items that leave the Trending Window to drop off the list even when no new views arrive, so that the list never shows stale entries to connected visitors.
32. As the site owner running the dev server, I want the existing presence mock to produce Trending and Viewing Now data, so that I can work on the UI without the Worker.
33. As a developer, I want automated tests that drive the real presence Object (including hibernation and alarms), so that the budget guard, de-duplication and window expiry are proven, not assumed.

## Implementation Decisions

The storage decision is recorded in ADR 0001: Trending lives in the existing presence Durable Object's SQLite storage, Item Views arrive over the existing presence WebSocket, and Analytics Engine and HTTP beacons were rejected. Domain terms follow `GLOSSARY.md`.

### Presence Object (server)

- **An Item View comes from `where`, not a new message.** The existing `where` message (which replaces the full key set a socket reports) stays the only thing a client sends. When a socket's new key set contains an `item:<pack>/<id>` key that the socket hasn't already counted in the current Trending Window, the server records one Item View for that key. Viewing Now keeps using the existing count of open sockets per key.
- **Item key format:** `item:<pack-id>/<item-id>`, for example `item:gamma-0.9.5/wpn_ak74`. The existing key pattern already allows this. `view:` keys stay accepted by the server, but no client sends them in this feature.
- **Storage:** a new SQLite table of 5-minute buckets, one row per (bucket start, item key) holding a count. Each Item View is upserted into it immediately, about one row written per view. In-memory state is only ever a cache, because hibernation wipes it.
- **Trending query:** sum the counts across the buckets in the window (the last 12 buckets, so the window moves in 5-minute steps), group by Pack, apply the Visibility Floor (at least 2), and keep the top 10 per Pack.
- **De-duplication:** each socket's set of Item keys already counted in the window lives in its WebSocket attachment, capped at about 200 keys (the attachment limit is 16 KB). Because a browser has one socket (Visitor = browser), a count of Item Views equals the number of distinct Visitors, which is what the Visibility Floor needs. A new socket starts with an empty set, so double counting after a reconnect is accepted.
- **Rate limits replace the lifetime caps.** The current caps (8 accepted updates per socket for its whole life, and closing after 64 messages) are replaced by rolling limits kept in the socket attachment, so they survive hibernation: about 1 accepted `where` per second and 60 per minute. A socket that keeps sending well beyond those limits is closed with code 1008 as today. The other existing limits stay: 8 keys per socket, 512-byte messages, and duplicate key sets ignored.
- **Daily budget guard:** the Object keeps a running count of Item View rows written for the current UTC day. At a soft cap (a constant of about 60,000, leaving room for history rows and alarms under the Free plan's 100k rows/day) it stops recording Item Views until 00:00 UTC. Viewing Now, the online counter and its history are not affected. The running count has to survive hibernation without an extra row write per view. It is persisted at bucket boundaries and the remainder is rebuilt from the bucket rows on wake.
- **Refresh without timers:** there is no `setTimeout` (it stops hibernation) and no recurring alarm. Alarms are set by one code path only, for the earlier of:
  - about 5 seconds after the first change not yet broadcast (only when such a change exists)
  - the next bucket boundary (only while at least one socket is open)

  The alarm handler prunes buckets that have left the window (keeping what the budget guard needs for the current day), broadcasts Trending if it changed, and re-arms only if something is still pending. The constructor never sets an alarm without checking for an existing one first. Errors in the alarm handler are caught and the alarm re-armed, as Cloudflare's docs recommend.
- **Broadcast contract:** a new server-to-client message, `{ type: "trending", packs: { "<pack-id>": [["<item-id>", count], ...] } }`, carries the top 10 for every Pack. It is sent on connect and on every Trending change. Outgoing messages are free, and the payload is small. The existing `count` message and its `here` map are unchanged, and Viewing Now reads `here`.
- **Clock:** the Object reads the current time through one method, so tests can step time across bucket boundaries.

### Client

- **Reporting views:** every tab reports the Item it currently has open, or none, to the presence leader tab over the existing BroadcastChannel. The open/close points are the single existing open-item path and the close-modal path. The leader sends one `where` holding the union of `item:` keys across its tabs, capped at 8 (most recent first). On (re)connect the leader sends the current union. Nothing is queued while disconnected.
- **Relaying:** the leader passes `trending` and `here` on to follower tabs over the BroadcastChannel. Today it passes only `count`.
- **Trending section:** a new section in the online-counter popover. It picks out the current Pack's list, resolves each item id against the Pack index for icon, localised name and category, skips ids the index doesn't know, and uses the existing navigate-to-item event when a row is clicked. Shared helpers come through inject, and the component uses the Options API.
- **Viewing Now badge:** in the item detail modal. It reads the `here` count for `item:<pack>/<id>` and shows "You + N others" only when the count is at least 2.
- **Kill switch:** a `trending` boolean in the presence config file, next to `enabled`. When it's false the client sends no `item:` keys and hides both the Trending section and the badge. The online counter carries on.
- **Strings:** all new UI text goes in the app translations source in en and ru, then the translations are regenerated.
- **Dev mock:** the presence mock emits plausible `trending` and `here` data.

### Configuration and deployment

- No new Cloudflare bindings or products. The SQLite table is created on demand by the Object, so no Durable Object migration is needed.
- The presence Worker deploys before Pages, as today, because the client relies on the new `trending` message.
- The presence Worker README is updated to describe per-key presence, Trending, the budget guard and the alarm schedule.

## Testing Decisions

- **There is one seam: the presence Durable Object.** Tests drive it the way production does. They open WebSockets through the Object's fetch upgrade, send `where` messages, read what the client sockets receive, fire alarms on demand, and evict the Object to simulate hibernation. They use `@cloudflare/vitest-pool-workers`, Cloudflare's documented Durable Object test harness, with real SQLite storage and `runDurableObjectAlarm` / `evictDurableObject` (version 0.16.20 or later for eviction). This adds `vitest` and `@cloudflare/vitest-pool-workers` as dev dependencies and a test config for the presence Worker, wired into `npm test`.
- **A good test** asserts only external behaviour: what a client socket receives, whether a socket is closed, whether an alarm is pending. It never reads the SQLite tables or private fields directly. The one exception is stepping the clock through the Object's time method.
- **Behaviours to cover:**
  - An `item:` key in `where` produces a Trending entry once it reaches the floor of 2 sockets. A single socket never appears.
  - The same socket re-sending or re-adding an Item within the window doesn't increase the count.
  - Trending is separate per Pack.
  - Top 10 ordering and truncation are correct.
  - An Item View drops out after the window: step the clock 60 minutes and fire the alarm.
  - Trending and the de-duplication state survive eviction with WebSockets hibernated.
  - The rate limits survive eviction, and a flooding socket is closed with 1008.
  - After the budget guard trips, new Item Views are not counted, the existing list is still broadcast, and the online count is unaffected. After the UTC day rolls over, counting resumes.
  - With no open sockets and nothing pending, no alarm is left armed.
  - The existing count, history and `here` messages still behave as before (regression).
- **The client is not covered by automated tests.** It is checked by hand against the dev mock and a deployed preview: multi-tab union, follower relay, Pack switching, empty state, ru strings, kill switch.
- **Prior art:** none in this repo. `npm test` currently points at a `tests/` folder that doesn't exist. The pattern follows Cloudflare's "Testing with Durable Objects" guide.

## Out of Scope

- Long-term or historical popularity ("most viewed this week / all-time") and any analytics product.
- Client use of `view:` keys (presence per page or tool, such as "3 in the Build Planner"). The server path stays, unused.
- Hardening against deliberate gaming (many sockets, scripted clients). There is no IP-based limiting.
- Queuing Item Views made while disconnected, and de-duplicating across reconnects.
- Trending as a sidebar or Item DB panel, or as its own page. The popover and the modal badge are the only places it appears.
- Filtering Trending by category group.
- Any Cloudflare Workers Paid plan features.

## Further Notes

- **Budget arithmetic (Free plan):** Item Views cost about 1 row written each. Alarms cost 1 request plus 1 row written, at most about 17k a day if every 5-second window had a change all day, and far fewer in practice. Incoming WebSocket messages are billed at 20:1. The soft cap of about 60k Item Views keeps total rows written under the 100k/day limit with room to spare.
- **Uncommitted work:** the working tree already has uncommitted presence Worker and OnlineCounter changes that add per-key `where` presence and a 3-second connect delay. This spec builds on that state and replaces its lifetime update cap.
- Cloudflare facts used here were checked against developers.cloudflare.com: hibernation, the 16 KB attachment limit, alarm semantics, 20:1 message billing, Free plan SQLite row limits, and the vitest-pool-workers test APIs.
