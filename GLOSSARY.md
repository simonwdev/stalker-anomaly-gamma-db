# GAMMA Tools

A reference site for the S.T.A.L.K.E.R. Anomaly / GAMMA modpacks: an item database, build planner, maps and calculators, with light live signals about what other visitors are doing.

## Data

**Pack**:
One supported mod pack version (e.g. GAMMA 0.9.5, Anomaly 1.5.3) whose game data the site presents. Every **Item** and every stat belongs to exactly one Pack.
_Avoid_: Version, modpack, dataset

**Item**:
A single game object in a **Pack**, identified by its game section name (e.g. `wpn_ak74`). The same section name in two Packs is two different Items for stats purposes.
_Avoid_: Entry, record, object

## Live signals

**Visitor**:
One browser using the site, counting all of its open tabs together. The site cannot tell people apart, only browsers.
_Avoid_: User, person, session, tab

**Item View**:
A **Visitor** opening an **Item**'s detail view. A Visitor reopening the same Item within the **Trending Window**, in any tab, is still one Item View; hover previews are not Item Views.
_Avoid_: Hit, impression, click, page view

**Trending**:
The **Items** with the most **Item Views** in the current **Pack** during the **Trending Window**. The site's primary meaning of "popular".
_Avoid_: Popular, most viewed, hot

**Trending Window**:
The recent period (the last 60 minutes) over which **Item Views** count towards **Trending**.

**Viewing Now**:
How many visitors currently have an **Item**'s detail view open. Shown only on that Item, never as a ranked list.
_Avoid_: Live viewers, watchers, online

**Visibility Floor**:
The minimum number of distinct **Visitors** (2) a count must reach before the site shows it, so no single Visitor's activity is ever revealed.
_Avoid_: Threshold, k-anonymity minimum
