# Issues to paste into GitHub, one at a time

Open issue 1 first. Open the next issue only after you've merged the previous pull request.

---

## Issue 1: Redesign foundation and Quarter view

@claude Our current UI doesn't match the design. Rebuild the front end to match `design/DESIGN.md`, `design/tokens.css` and `design/screens/`.

Rules:
- Keep the existing framework, data sources, API calls and business logic. Replace only the UI layer: components, styles and layout.
- Remove the old styles this work makes unnecessary, so the two looks don't mix.
- If the existing data is missing something the design needs, such as stage dates, related-content types or date history, wire up what exists and list the gaps in the PR. Don't invent data.

Scope for this PR:
1. Add the design tokens (tokens.css) and load the Inter and Space Grotesk fonts.
2. Build the app shell: the app bar with Quarter, Compare, Timeline, Relations 3D and Watchlist navigation; the filter rail with include/exclude facets and live counts; and the active filter bar. Keep filter state in the URL, shared across views.
3. Build the Quarter view (`design/screens/Main.dc.html`): the quarter board, the detail panel, related content with tabs, and hide-source.

Views without a matching screen in the current app can be placeholder routes for now.

Start by posting a short plan as a comment that maps the current components to the design. Then implement it.

Acceptance criteria:
- [ ] The Quarter view matches Main.dc.html in layout, colours and type.
- [ ] Clicking a facet cycles include → exclude → clear, and counts update as in DESIGN.md §2.
- [ ] Filters survive switching views and reloading the page.
- [ ] Every control can be reached by keyboard and has an accessible name.
- [ ] The layout stacks cleanly at 390px wide.

---

## Issue 2: Timeline view
@claude Build the Timeline view to match `design/screens/Timeline.dc.html` and DESIGN.md §3. Reuse the shell and filters from the Quarter view. That means the zoom levels, collapsible family groups, lifecycle bars, today line, selected-product strip, and the overview chart that scrolls the timeline.

## Issue 3: Compare quarters
@claude Build the Compare view to match `design/screens/Compare.dc.html` and DESIGN.md §3. That means the quarter pickers, swap button, summary tiles, "moved forward in both quarters", the two quarter columns and the family chart.

## Issue 4: Relations 3D
@claude Build the Relations 3D view to match `design/screens/Relations.dc.html` and DESIGN.md §3. Use WebGL (three.js / react-three-fiber or 3d-force-graph, whichever fits our stack). Keep all the navigation the design describes: drag to orbit, scroll to zoom, click to fly to a node, the path breadcrumb, the neighbourhood (hops) control, Fly-to search, on-screen camera controls, and auto-orbit that pauses while the pointer is over the canvas. It must stay smooth at around 1,000 nodes.

## Issue 5: Watchlist and alerts
@claude Build the Watchlist view to match `design/screens/Watchlist.dc.html` and DESIGN.md §3. That means the watched products with next milestones and date-moved warnings, the change feed with tabs and unread state, and the alert rules and delivery settings. If the backend can't store these yet, list what's needed in the PR.

---

© 2026 Alexander Meijers. All rights reserved. See [LICENSE](../LICENSE).
