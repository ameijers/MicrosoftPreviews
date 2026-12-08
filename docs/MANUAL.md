# Preview Radar user manual

Preview Radar shows what Microsoft is previewing, rolling out, releasing and retiring across Azure,
Microsoft 365, Dynamics 365, Power Platform, Security, Fabric, Windows and developer tools. It collects
this from Microsoft's public roadmaps, update feeds and documentation, and shows it by quarter, on a
timeline, grouped into topics, and as a map of features that read alike.

This manual is for people using the site. To install or run it yourself, see the
[README](../README.md).

## Contents

- [Where the data comes from](#where-the-data-comes-from)
- [When it's refreshed](#when-its-refreshed)
- [Reading statuses and dates](#reading-statuses-and-dates)
- [Finding your way around](#finding-your-way-around)
- [The simple view](#the-simple-view)
- [Filters, search and saved views](#filters-search-and-saved-views)
- [The views](#the-views): [Quarter](#quarter), [Compare](#compare), [Timeline](#timeline),
  [Topics](#topics), [Relations](#relations), [3D map (experimental)](#3d-map-experimental),
  [Watchlist](#watchlist), [Sources](#sources)
- [Sharing and exporting](#sharing-and-exporting)
- [What's kept in your browser](#whats-kept-in-your-browser)
- [Keyboard](#keyboard)
- [Questions and problems](#questions-and-problems)

## Where the data comes from

Everything comes from public Microsoft sources. Nothing needs a sign-in, and nothing is added by hand.

| Source                    | What it contributes                                                                                                                                                                                                            |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Microsoft Copilot Roadmap | The Microsoft 365 roadmap: Microsoft 365, Dynamics 365, Power Platform, Security…                                                                                                                                              |
| Azure Updates             | Azure previews, general availability and retirements                                                                                                                                                                           |
| Fabric roadmap            | Microsoft Fabric features, planned and released                                                                                                                                                                                |
| Microsoft Learn           | What's new for Entra, Intune, Defender XDR, Purview, Sentinel, Copilot Studio and Fabric; the Microsoft 365 Copilot release notes; Windows deprecated features; the Windows message center; the Azure DevOps features timeline |
| Edge Beta release notes   | Microsoft Edge features and announcements                                                                                                                                                                                      |
| Windows Insider blog      | Windows features being tested with Insiders                                                                                                                                                                                    |
| GitHub changelog          | GitHub features and changes                                                                                                                                                                                                    |
| Microsoft Lifecycle       | Products and versions that retire or reach the end of support this year and next                                                                                                                                               |
| Microsoft Graph changelog | Changes to the Microsoft Graph API in the last 12 months                                                                                                                                                                       |

Each feature also gets **related content**: Microsoft Learn documentation and training, Microsoft code
samples, Microsoft DevBlogs posts, GitHub repositories and answered Stack Overflow questions. Each link
is marked as published by **Microsoft** or by the **community**.

The site isn't affiliated with Microsoft. When the radar and Microsoft's own page disagree, Microsoft's
page is right: every feature links to its source.

## When it's refreshed

| What                         | How often                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------ |
| Features, statuses and dates | Every 6 hours (at about 00:07, 06:07, 12:07 and 18:07 UTC)                           |
| Features that were removed   | Once a week, a full read of each source finds features the source no longer lists    |
| Similar features and topics  | After each 6-hourly refresh, for the features that changed                           |
| Related content              | Every hour, a batch at a time: each feature's links are looked up again every 7 days |
| What you see in the browser  | When you open or reload the page; the site doesn't update an open page by itself     |

The top bar shows when the sources were last read ("Sources synced 2 h ago"). If one failed, its dot
turns amber; the [Sources](#sources) page says which one and why.

Some things to know:

- **New features appear within about 6 hours** of Microsoft publishing them, plus however long it takes
  the source itself to publish.
- **Related content for a new feature takes up to a day** to appear. It's only collected for active
  features (planned, in preview or rolling out) dated in the last 12 months, so older and generally
  available features show a note instead.
- **Reload the page** to see the latest data. Answers are cached for up to 5 minutes, so a reload just
  after a refresh may still show the previous data.

## Reading statuses and dates

Every status has a shape as well as a colour, so you can tell them apart without colour:

| Shape                      | Status                                        |
| -------------------------- | --------------------------------------------- |
| Dashed grey ring           | **Planned**: announced, no preview yet        |
| Dashed violet ring         | **Private preview**: by invitation or sign-up |
| Half-filled amber circle   | **Public preview**: anyone can try it         |
| Three-quarters filled blue | **Rolling out**: reaching tenants over time   |
| Filled blue circle         | **Generally available**                       |
| Grey circle with a slash   | **Retiring**                                  |

**Dates are only as precise as the source.** If Microsoft says "Q1 2027", the radar says "Q1 2027" and
never invents a day. A date known only to the month spans the whole month in the Quarter view.
Milestones still to come are drawn dashed and marked **Planned**.

A feature's **status** in the views is the stage it has reached by today, from its dates. It can differ
from the source's own status label for a few days around a milestone.

## Finding your way around

- **Top bar:** the views (Quarter, Compare, Timeline, Topics, Relations, Watchlist), the search box,
  the **Simple / Full** switch, when the sources were last read, **Save view**, **Export** and the light/dark switch.
- **Filters**, on the left.
- **The view** in the middle.
- **Details**, on the right, for the selected feature: its lifecycle with dates, how to get access,
  similar features, related content, its description and a link to the source.

The three always sit side by side: the side panels never move below the view. On screens at least 1,100
pixels wide, each of the three scrolls by itself: scroll down a long quarter and the details stay where
they are. Selecting another feature brings the details back to the top.

**The tour.** On your first visit a six-step tour points out the views, the filters, the cards, the
details and the buttons at the top. Skip it with Escape or **Skip the tour**; take it again any time with
the **?** button at the top right.

**Light or dark.** The sun button at the top right switches to light mode (dark text on a light
background), the moon button back to dark. Until you pick one, the site follows your device's setting.
The 3D map stays dark in both.

**Explanation bubbles.** Rest the mouse on a button, a view name, a status shape in a legend or a filter
for a moment, and a bubble explains it in plain words, such as "Half-filled orange circle: anyone can try
it, but it is not finished." With the keyboard, tabbing onto it shows the bubble straight away. Escape, a
click or scrolling closes it. On a milestone or a feature name, the bubble gives the full name when the
card shortens it.

**Fold a side panel away** to give the view more room: the **‹** button at the top of the filters folds
them to the left edge, the **›** button at the top of the details folds them to the right edge. A folded
panel is a thin strip with its name ("Filters (2)" shows that 2 filters are applied; a dot on "Details"
shows that a feature is selected). Click the strip to bring the panel back. The site remembers which
panels you folded.

**On smaller screens** (under 1,100 pixels wide, such as a laptop window side by side with another or a
tablet), both panels start folded. Opening one slides it over the view instead of squeezing the page;
close it with its **›** or **‹** button, by clicking beside it, or with Escape. Selecting a milestone or
a feature opens the details by themselves (except in Relations, where clicking moves the map).

**Resize the side panels** by dragging the inner edge of the filters or the details panel. A teal line
shows when you're on it. Double-click the edge to reset it. With the keyboard, tab to the edge and use
the arrow keys (Shift moves faster); Home resets. This works on screens at least 1,100 pixels wide.

## The simple view

If the full view is too much, choose **Simple** at the top. It has no boards, timelines or side panels,
just three lists. Each feature gets one sentence about where it stands.

- **New in the last 30 days:** previews that started and features that became available. A date known
  only to the quarter or year doesn't count as new.
- **Coming in the next 3 months:** previews and releases Microsoft expects soon. Dates can move.
- **Going away in the next 12 months:** features and products Microsoft will retire.

Each list shows the first 8, and **Show all** shows the rest. Click a feature to open it. You'll see its
full title, its status now, all its dates and a link to the source. **See it in the full view** opens
the same feature in the Quarter view.

**My products.** Type in **Add a product** (for example "Teams" or "Teams calling") and pick from the
list. The product becomes a chip, and the lists show only its features. Remove a chip with its ×. With no
chips you see all products. Filters you set in the full view carry over. If any of them aren't products,
a line under My products names them, with **Clear these**.

The search box, **Export** and light/dark work as in the full view. Export gives the three lists, each
feature with its sentence. **Full** takes you back with the same products picked. The site always
opens in the full view, with the products you picked; a link to `/simple` opens the simple view.

## Filters, search and saved views

**Filters have three states.** Click a value once to **include** it (a tick), again to **exclude** it (a
minus), and a third time to clear it. Within a group, included values combine with "or", and an excluded
value always wins. Different groups combine with "and". The number next to each value is how many
features you'd see if you picked it.

| Group            | What it filters                                                                                 |
| ---------------- | ----------------------------------------------------------------------------------------------- |
| Lifecycle status | Planned, private preview, public preview, rolling out, generally available, retiring            |
| Product family   | A family, one product within it (open the family with its arrow), or an area of a large product |
| Cloud            | Commercial, GCC, GCC High, DoD, or **Not stated** (only the Microsoft 365 roadmap says)         |
| Related content  | Docs, blogs, code and community links, and **Microsoft sources only**                           |

**Find a product or area**, at the top of Product family, searches every family at once. A product is
filed under one family, which isn't always the one you'd guess: Contact Center is under Dynamics 365.
Type "contact center", "teams calling" or "intune android" and click the result.

**Areas** split a few large products more finely. Open a product with its arrow to see them:

| Product                           | Areas                                                                                                                                                                                       |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Microsoft Teams                   | Calling & phone (including queues and contact centres), Meetings & events, Chat & channels, Rooms & devices, Copilot & agents, Apps & workflows, Admin & governance                         |
| Microsoft Copilot (Microsoft 365) | Copilot Chat, Agents, In Word, Excel, PowerPoint, Outlook, Teams, Search & knowledge, Admin & control                                                                                       |
| Outlook                           | Calendar & scheduling, Mail, Copilot in Outlook                                                                                                                                             |
| Microsoft Purview                 | Data loss prevention, Labels & information protection, eDiscovery & audit, Insider risk & communication compliance, Retention & records, AI and Copilot security, Data governance & catalog |
| Microsoft Entra                   | ID Governance, Sign-in & Conditional Access, External ID & guests, Agent ID, Private & Internet Access, Apps & workload identities                                                          |
| Microsoft Intune                  | Windows, Apple, Android, App management, Security & compliance, Updates                                                                                                                     |

The sources don't tag these areas: the Microsoft 365 roadmap says only "Microsoft Teams". The radar
places a feature in an area by the words in its title and summary ("call", "PSTN", "queue" for Calling),
so a feature can be in more than one area, and one that matches none is in **Other**. Treat the areas as
a good first cut, not as Microsoft's own grouping.

Every active filter, and the search, shows as a chip above the view. Remove one with its ×, or **Clear all**.
A product the other filters leave nothing of stays listed at 0, so the list never loses one. **Reset all
filters** at the top of the filter panel clears every filter and the search.

**Hide a site** you don't want to see with the hide button beside any related link. Hidden sites apply
everywhere, including the watchlist; remove them from the chips to see them again.

**Search** finds features by title, product and tag. Press `/` anywhere to jump to the search box.

**Saved views** keep a set of filters under a name. Four come built in: **Everything**, **Previews to
watch**, **Newly generally available** and **Cloud & data, no community**. To add your own, set your
filters and use **Save view** in the top bar. Saved views are kept in this browser only.

## The views

### Quarter

Every milestone (preview, rollout, general availability, retirement) that falls in one quarter, with a
column per month.

![The Quarter view: Q4 2026 with lanes per family, and a feature selected in the details panel](images/quarter.png)

_Above: Q4 2026, in lanes by family. Each card is one milestone: its shape and colour give the stage,
and the line marked **Today** splits what happened from what's planned. The selected feature is on the
right, with its lifecycle and its similar features._

- Move between quarters with the arrows beside the title (2024 to 2028). It opens on the current quarter.
- **Group lanes by** family or by status.
- **Each lane has three columns, one per month.** A milestone sits in the month its date falls in, sorted
  by date. The current month is tinted and marked **Today**, with a line in it between what happened and
  what's coming.
- **"Sometime in Q4 2026"**, at the top of a lane, holds milestones the source dates only to the quarter,
  the half year or the year. They can land any time in the quarter, so they don't sit in a month.
- A busy month shows its first milestones, then **+12 more in November**: click it to list the rest of
  that month, and **Show fewer** to fold them again. Every month and the "Sometime" row fold on their own.
- **Text: Comfortable or Compact.** Comfortable (the default) uses larger text and full names, with 4
  milestones per month before "+ more". Compact uses smaller cards and shows 8. The site remembers your
  choice.
- On a narrow screen the board scrolls sideways, so the months keep their width.
- Click a milestone to see the feature in the details panel.

### Compare

Two quarters side by side; by default the same quarter last year against this one.

![The Compare view: Q4 2025 against Q4 2026](images/compare.png)

_Above: Q4 2025 against Q4 2026. The tiles count each kind of milestone in both quarters (grey, then
white) with the change in between. **Moved forward in both quarters** lists features that were in
preview in the first quarter and generally available in the second. Below, each quarter's
milestones._

- Pick the quarters with **Quarter A** and **Quarter B**, or swap them.
- Tiles show each kind of milestone and how much it changed.
- **Moved forward** lists features that progressed between the two quarters (for example from preview to
  general availability).
- Below, both quarters' milestones by kind, each linking to the feature in the Quarter view, and a chart
  per family.

### Timeline

2024 to 2028, one row per feature, grouped by family. Each stage is a coloured bar segment, retirement is
a tick, and a line marks today.

![The Timeline view: two years around today, with a feature selected](images/timeline.png)

_Above: the timeline zoomed to 2 years. Amber is public preview and blue generally available; the
diamonds are the milestones. The selected row is highlighted, with its latest milestone labelled on
the bar ("GA · Nov 2026"), and its details are on the right._

- It **opens on today**, showing 2 years. **Jump to today** brings you back.
- **Zoom** with the slider, or the − and + buttons: from all 5 years down to 6 months. Hold Ctrl (⌘ on a
  Mac) and scroll over the timeline to zoom around the pointer.
- Scroll sideways to move through time, or click a quarter in the overview bar below to jump there.
- Each family shows 10 features at first, those with several stages and closest to today. **Show 50
  more** adds more; a family's name folds it away.
- Select a feature to see its details in the panel on the right (lifecycle, how to get access, similar
  features, related content and description), and its stages below the timeline, with links to the
  Quarter view and Relations.

**Similar features**, in the details panel of every view, lists the features that read most like the
selected one, most alike first: how alike (as a percentage) and what they share ("same product: Entra
ID", "both mention passkeys"). The first 5 show; **Show all** lists the rest. If the feature belongs to a
topic, a link above the list opens it. Only features that pass your filters are listed. The Quarter
and Timeline screenshots show it in the panel on the right.

### Topics

Features grouped by subject, across products and families: "Entra ID · passkeys", "Azure Backup ·
immutable vaults". Nobody files them by hand: after each refresh the radar groups features whose meaning
is close (see [how the links are made](#how-the-links-are-made)) and names each group after the products
and words its features share. Only features dated 2024 to 2028 are grouped. A feature belongs to one
topic at most, and features that don't fit any group closely aren't in one.

![The Topics view: topic cards sorted by most active](images/topics.png)

_Above: the most active topics. Each card shows the topic's name (product · shared words), its size and
families, a bar of its features' statuses, what happened in the 90 days either side of today, and a
chart of milestones per quarter with a mark for today. **Across families** marks topics whose features
come from more than one family._

**The list**

- Each card shows the topic's name, how many features it has and in which families, a bar of their
  statuses, what happened lately ("3 milestones in the last 90 days · 2 coming in the next 90 · 1 new"),
  and a small chart of milestones per quarter from 2024 to 2028, with a mark for today.
- **Sort** by **Most active** (the most milestones in the 90 days either side of today; the default),
  **Largest** or **A–Z**.
- **Find a topic** searches names, words, products and families.
- **Only topics across families** keeps the topics whose features come from more than one family (marked
  **Across families**), such as identity features filed under both Security and Microsoft 365.
- Your filters apply: a topic shows only the features that pass them, and disappears when fewer than 2
  do.

**A topic's page**

- **What they share:** the products and words that name it, and how closely its features read alike.
- Numbers: features, how many are in preview, rolling out or generally available, and milestones in the
  last and next 90 days.
- A timeline of its features, 2024 to 2028, earliest first. Select one to see its details on the right.
- **‹ All topics** goes back to the list. The page's address can be shared like any other view.

![A topic's page: Power Apps · model driven](images/topic-page.png)

_Above: the "Power Apps · model driven" topic. **What they share** shows the products (in green) and
words that name it. The tiles give its numbers, and the timeline lists its 41 features, earliest
first. One is selected, and its details panel links back to the topic._

Topics are rebuilt after each refresh. A topic keeps its address while most of its features stay in it,
but its name can change as features join or leave.

### Relations

The neighbourhood of one feature. The selected feature is in the middle. The features that read most
like it sit around it, closer and joined by a thicker line the more alike they are. On an outer ring,
each of those brings its own closest matches.

![The Relations view: the neighbourhood of an eDiscovery feature, with one neighbour hovered](images/relations.png)

_Above: the neighbourhood of "eDiscovery (Premium) – Hold reports". Each feature on the inner ring
reads like it, and each brings two of its own closest matches on the outer ring. The pointer is on
"eDiscovery-Tenant level process report": its lines light up, the rest fades, and the caption below
says why it's linked (75% alike, the same product, both mention "ediscovery"). On the right, the same
links as a list._

- **Pick a feature:** select one in any other view, use **Find a feature** above the map, or start from
  one of the features with a milestone coming up.
- **Hover over** (or tab to) a feature to see how alike it is and what the two share. Its lines light
  up.
- **Click** a feature (or press Enter) to move it to the middle. **Path**, above the map, shows where
  you've been; click a step to go back.
- Colour is status. A line between two features on the inner ring means they read alike too (70% or
  more).
- **Names** wrap onto two lines. Around the middle, a name leaves out a leading product name that only
  repeats its product ("Microsoft Purview compliance portal: eDiscovery hold reports" shows as
  "eDiscovery hold reports"). An outer-ring name that would overlap another is hidden. Hover over a
  feature (or tab to it) for its full name.
- Up to 8 features sit on the inner ring (60% alike or more) and up to 12 on the outer ring. Only
  features that pass your filters are drawn; the feature in the middle stays even if it doesn't.
- The details panel on the right shows the feature in the middle, with its full **Similar features**
  list.

### 3D map (experimental)

**3D map**, in the Relations view, opens a 3D map of everything at once. It's experimental: good for a
first look at how families and features cluster, but harder to read than the other views. **Back to the
neighbourhood** returns to Relations.

![The experimental 3D map: families orbiting the centre](images/map-3d.png)

_Above: the 3D map from a distance. Each ring is a family, with its features around it; the lines
join features that read alike. Fly to, the neighbourhood and the layout settings are on the left, and
the camera buttons at the bottom._

Families orbit the centre, each feature sits beside its family, close to features that read alike, and
the selected feature's related content sits beside it.

**Moving around**

- **Drag** to turn the map, **scroll** to zoom, **click** a point to travel there.
- **Go to**, above the map: pick a family, then a feature in it, without clicking in the map.
- **Fly to**, in the left panel: search for a feature, family or source, or click a family name.
- The **camera buttons** (bottom left) tilt, turn, zoom and go back to the overview (the house button).
- **Path**, top left, shows where you've been; click a step to go back.

**What you see**

- Rings are families, spheres are features (coloured by status) and squares are related content (filled
  for Microsoft, outlined for the community). Open **Legend** (bottom right) for the key.
- Lines join similar features. The line from a feature to its family stays faint unless you're on it.
- **When you select something, it stands out:** it and what it's connected to grow, and the rest of the
  map fades to a faint backdrop. Choose how far "connected" reaches under **Neighbourhood of focus**.
- The panel on the right lists every connection of the selected node: its family, similar features and
  related content. Everything on the map can be reached from that list too.
- **Why two features are linked:** each similar feature shows how similar it is, and what the two share:
  the same product, or words both use ("both mention passkeys, entra"). Some read alike without sharing
  words. **How are these linked?**, under the name of the selected node, explains the rules.

#### How the links are made

- **Similar:** a language model that runs inside the radar (nothing is sent to an outside service) reads
  each feature's title, products and summary, and turns them into a fingerprint of its meaning. Features
  whose fingerprints are at least 70% alike are linked, up to 4 each; for the feature you selected, 65%
  and up to 8. Similar features also sit close together within their family.
- **Part of:** the product family the source files the feature under.
- **Related content:** found by searching Microsoft Learn, DevBlogs, GitHub and Stack Overflow for the
  feature, and kept only when it reads like the feature.
- **Topics** and the **Relations** view use the same fingerprints. A topic is a group of features that
  are closely linked to each other; Relations shows the links around one feature, from 60% alike.
- Hover over any point to see its name. Labels that would overlap are hidden to keep the map readable.

**Making it calmer or busier** (in the left panel, under **Layout**)

- **Neighbourhood of focus:** 1 hop (direct links only), 2 hops (the default: also what those link to) or
  everything (nothing fades). The family is a stop, not a route: 2 hops doesn't light up the whole family.
- **Features drawn:** 150, 400 (the default), 1,000 or **All**. Fewer reads more easily and runs faster on
  slow computers; All draws every feature that passes your filters, which is busy unless you filter first.
  Features left out are still reachable with Go to and Fly to.
- **Spacing:** loosens each family's cluster, so its features sit further apart (1× to 3×). Families move
  apart a little too, and the whole map still fits the screen.
- **Auto-rotate the map:** the slow turn. Untick it to keep the map still. It pauses anyway while the
  pointer is over the map.

### Watchlist

Follow the features you care about.

- **Watch a feature** with the **Watch** button in its details (in any view with the details panel), or
  search for it at the top of the Watchlist.
- Each card shows the feature's status, its next milestone and when ("in 3 months"), or when it reached
  its latest stage. An amber warning shows when an announced date moved, and by how much.
- **What changed** lists, newest first: milestones reached, dates announced or moved, and new related
  content, for the last 12 months. Tabs filter by kind. Changes from the last 14 days are marked **New**
  until you **Mark all as read**. The Watchlist link in the top bar shows how many are unread.
- **Alert settings** let you choose what you'd like to be alerted about and how (email frequency, a
  Teams channel, an RSS feed).

> **Alerts are not sent yet.** Sending them needs sign-in and a server-side store, which the site
> doesn't have. Your watchlist and settings are kept in this browser only, so they don't follow you to
> another computer or browser.

The watchlist only knows about date changes that happened since the radar started tracking a feature,
so "date moved" warnings build up over time.

### Sources

Every source: what it covers, how it's read, the addresses it reads, how many features it contributes,
when it was last read, and the error if the last read failed. Each links to its features in the Quarter
view.

![The Sources page: each source with its status](images/sources.png)

_Above: each source says what it covers, how it's read, how many features it contributes and when it
was last read. **Up to date** means the last read worked._

## Sharing and exporting

- **The address is the view.** Filters, the quarter, the zoom and the selected feature are all in the
  link, so copy the address bar to share exactly what you see.
- **Export** downloads the features in the current view. In the Quarter view that's the features with a
  milestone in the quarter; in Compare, those of both quarters; elsewhere, every feature that matches the
  filters. Pick a format from the menu:
  - **CSV for Excel:** one row per feature, with every date in its own column.
  - **Markdown:** a readable list per product family, with the status, the dates and a link to the
    source. Paste it into a wiki, a Teams post or an email. At the top: what it covers, the filters, the
    date, and a link that opens the same view.
  - **PDF or print:** the same report in black on white, ready to print. To get a PDF, choose "Save as
    PDF" (or "Microsoft Print to PDF") as the printer. Printing the page any other way (Ctrl+P) gives the
    same report.
- The home page reopens the last view you used.

## What's kept in your browser

These are stored in your browser's local storage, not on the server, and only on this computer and
browser:

- your saved views and the last view you used (the simple view's filters too, but the site always opens
  in the full view);
- the widths of the side panels, and which ones you folded away;
- how topics are sorted;
- the Quarter view's text size (Comfortable or Compact);
- light or dark mode, once you've picked one;
- that you've seen the tour;
- the 3D map's layout: features drawn, spacing, auto-rotate and whether the legend is open;
- your watchlist, what you've read, and your alert settings.

To start fresh, clear this site's data in your browser's settings (site settings, then "Clear data").

## Keyboard

| Key               | Where                  | Does                                      |
| ----------------- | ---------------------- | ----------------------------------------- |
| `/`               | Anywhere               | Jump to the search box                    |
| Tab, Shift+Tab    | Anywhere               | Move between controls                     |
| Escape            | Anywhere               | Close an explanation bubble               |
| Arrow keys        | A panel's resize edge  | Make the panel wider or narrower          |
| Home              | A panel's resize edge  | Reset its width                           |
| Enter             | A feature in Relations | Move it to the middle                     |
| Arrow keys        | 3D map                 | Turn (left and right) and tilt (up, down) |
| `+` and `-`       | 3D map                 | Zoom in and out                           |
| Home              | 3D map                 | Back to the overview                      |
| Ctrl (⌘) + scroll | Timeline               | Zoom around the pointer                   |

Every view works with the keyboard and a screen reader. In Relations, every feature on the map can be
reached with Tab and says how alike it is. In the 3D map, the panel on the right lists every connection,
so you can travel the map without the mouse.

## Questions and problems

**A feature I know about is missing.** It may not be in any of the sources yet, it may fall outside 2024
to 2028, or a filter may be hiding it: check the chips above the view, or pick the **Everything** saved
view. New features take up to 6 hours to appear.

**A date looks wrong.** The radar shows what the source says, only as precisely as it says it. Follow
the source link in the details panel to check. If the source changed the date, the change appears after
the next refresh.

**There's no related content for a feature.** It's collected only for active features dated in the last
12 months, and a new feature's links take up to a day. When little is found, the panel shows links
found for the most similar earlier features instead.

**A topic's name doesn't fit all its features.** Names come from the products and words most of its
features share, so a few may not mention them. Topics are grouped by meaning, not by words.

**A topic I bookmarked has gone.** Topics are rebuilt after each refresh. When most of a topic's
features move to other topics, it gets a new address, and the old link shows the list of topics.

**Relations says nothing reads closely alike.** Either no feature is 60% alike or more, or your filters
hide the ones that are: try the **Everything** saved view.

**The 3D map is slow or busy.** Set **Features drawn** to 150, raise the **Spacing**, or untick
**Auto-rotate**. The view needs WebGL; if your browser has it turned off, the map says so.

**The data looks old.** Reload the page. If "Sources synced" in the top bar says more than 6 hours ago,
a refresh may have failed: the [Sources](#sources) page shows which source and why.

**My watchlist is gone.** It's kept in the browser you made it in. Clearing site data, a private window
or another browser starts with an empty watchlist.

---

© 2026 Alexander Meijers. All rights reserved. See [LICENSE](../LICENSE).
