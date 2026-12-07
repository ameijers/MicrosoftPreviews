# Atlas: design specification

Atlas collects Microsoft products and services in private preview, public preview, general availability and retirement, together with the content written about them (Microsoft Learn docs, Microsoft blogs, code samples, videos, and community and third-party articles). People select, filter and exclude results, and look at them in five views.

This folder is the design source of truth. Build the app to match it.

- `screens/*.dc.html`: one file per screen, exported from the design canvas. Each file is HTML with inline styles. `{{name}}` placeholders, `<sc-for>` loops and `<sc-if>` conditions are filled in by the `<script type="text/x-dc">` block at the bottom of the file, which also holds the sample data and the interaction logic. Read the markup for layout and styling, and the script for behaviour. Do not ship the `.dc.html` format itself; rebuild the screens as normal components.
- `tokens.css`: the colours, type, radii and spacing as CSS custom properties.
- This file: the rules the screens follow, so behaviour stays consistent where the mockups leave gaps.

The product names in the mockups are real. All dates, related articles and activity items are illustrative sample data. Values in square brackets, such as `[LAST SYNC]`, are placeholders for real data.

## 1. Visual language

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0F1218` | Page ground |
| `--surface` | `#12161E` | Panels, cards, app bar |
| `--surface-2` | `#161A22` | Buttons, inputs, chips |
| `--surface-3` | `#1A1F2B` | Hover rows, items |
| `--border` | `#232938` | Panel borders |
| `--border-strong` | `#2A3040` | Control borders |
| `--divider` | `#1C2130` | Row dividers |
| `--text` | `#E7EAF0` | Primary text |
| `--text-2` | `#D5DAE3` | Secondary text |
| `--muted` | `#A3ACBE` | Supporting text |
| `--faint` | `#8891A5` | Labels, counts |
| `--accent` | `#5EE0C1` | Selection, "include", focus ring, today marker |
| `--exclude` | `#FF8A65` | "Exclude", warnings, unread |
| `--st-private` | `#C4B5FD` | Private preview |
| `--st-public` | `#F5A524` | Public preview |
| `--st-ga` | `#5AA9FF` | Generally available |
| `--st-retire` | `#8891A5` (bars use `#C8CEDA`) | Retirement |

- **Type:** Space Grotesk 600–700 for headings and big numbers, Inter 400–600 for everything else. Body text is 13.5–14px, labels 11–12.5px, and the page title is 30px.
- **Shape:** panels use a 12px radius, controls 8–10px, chips and pills are fully rounded, and 1px borders are used throughout. There are no drop shadows except the glow on the focused node in the 3D view.
- **Status is never shown by colour alone.** Each status also has its own glyph shape:
  - Private preview: a dashed ring
  - Public preview: a half-filled circle
  - GA: a filled circle
  - Retirement: a ring with a slash
  - On timeline bars, private preview is a dashed outline, and stages that are announced but not yet reached are dashed outlines in the stage colour.
- **Minimum sizes:** touch targets are at least 40px, and 44px for primary list items. Every interactive element is a real `<button>`, `<a>`, `<input>` or `<select>`. Icon-only buttons have an `aria-label`. Focus shows a 2px accent outline.
- **Layout:** the layout is fluid. The app shell is a top bar plus a wrapping row of a filter rail (about 272px), the content area (which takes the remaining space) and an optional detail panel (about 340px). On narrow screens these stack.

## 2. Shared components

1. **App bar.** This holds:
   - the logo and app name
   - view navigation in this order: Quarter, Compare, Timeline, Relations 3D, Watchlist (Watchlist carries an unread badge)
   - global search
   - sync status
   - Save view and Export buttons
2. **Filter rail.** This has three facet groups:
   - Lifecycle status
   - Product family: Azure, Microsoft 365, Power Platform, Dynamics 365, Security, Fabric, Windows, GitHub
   - Related content: Microsoft Learn docs, Blogs & announcements, Code samples, Videos, Community & third-party

   It also has a "Microsoft sources only" switch and saved views. Each facet row shows its live count.
3. **Three-state facet.** Clicking a facet cycles it through neutral, then included (accent box with a check mark), then excluded (exclude-colour box with a minus sign and struck-through label), then back to neutral. The filtering rules within one group are:
   - An item whose value is excluded is always hidden.
   - If any value in the group is included, only items with an included value pass.
   - Otherwise the item passes.
   - Groups combine with AND.
   - A facet's count is computed with every other group's filters applied, but not its own group's.
4. **Active filter bar.** Every included or excluded value, the Microsoft-only switch and each hidden source appear as removable chips, with a "Clear all" link. When nothing is applied, it shows a single line saying so.
5. **Hide source.** Any related-content row can hide its source domain everywhere. Hidden sources show as chips, and removing the chip undoes the hide.
6. **Filter state belongs to the whole app.** It carries across views and lives in the URL so views can be saved and shared. In the mockups each screen keeps its own state; the real app must share it.

## 3. Views

### Quarter view (`Main.dc.html`)
- **Header:** previous and next quarter buttons around a title such as "Q4 2026" with its date range, a "Current quarter" badge when the quarter contains today, a milestone count with how many milestones the filters hide, and a lanes toggle to group by Family or Status.
- **Board:** a column of lane labels plus a day grid for the quarter. Each milestone (a product reaching a stage) is a pill that starts on its date and shows the status glyph, the product name, the stage and the date. Milestones dated in the future use a dashed border. A vertical accent line marks today. Lanes with no milestones are hidden.
- **Detail panel:** opens for the selected product. It shows:
  - the family and product name
  - the current status
  - a lifecycle list with dates and "Now" or "Planned" tags
  - links to the timeline and relations views
  - related content with tabs by type and counts, where each row shows a type tag, the title as a link, the source, the date and whether it's from Microsoft or the community, plus a hide-source button
- **Empty state:** when nothing matches, it offers "Clear all filters".

### Compare quarters (`Compare.dc.html`)
- **Quarter pickers:** two drop-down lists (A and B) and a swap button.
- **Summary tiles:** one per milestone type, showing the A count, an arrow, the B count and a signed difference (accent when B is higher, exclude colour when B is lower).
- **"Moved forward in both quarters":** products that have a milestone in both quarters, shown as "from stage → to stage".
- **Quarter columns:** two side-by-side columns listing milestones grouped by type. Items that appear in both quarters carry an "In both" tag.
- **Family chart:** paired horizontal bars per family (A in grey, B in accent) with the signed difference.

### Multi-year timeline (`Timeline.dc.html`)
- **Axis:** 2024 Q1 to 2028 Q4, with year and quarter headers and a "Today" line.
- **Zoom:** 5 years (fits the width), 2 years or 1 year. The track scrolls horizontally while the product names stay fixed. A "Jump to today" button scrolls to today.
- **Rows:** grouped by family, with collapsible group headers. Each product bar has a segment per stage, running from that stage's date to the next stage's date.
  - A GA stage with no later stage fades out to the end of the axis.
  - A preview stage with no later stage runs to today.
  - Diamond markers sit at stage starts, and a tick marks retirement.
  - The selected row shows a label for its latest stage.
- **Selected product strip:** stage chips with dates (a dashed border means planned), a related-source count, and links to other views.
- **Overview:** a bar chart of milestones per quarter (the current quarter in accent, future quarters dimmed). A window frame shows the visible range, and clicking a bar scrolls the timeline to that quarter.

### Relations 3D (`Relations.dc.html`)
- **Graph:**
  - Nodes: product families (rings arranged on an orbit), products (spheres coloured by status, clustered around their family), and content items (small squares beside their product, filled for Microsoft sources and outlined for community sources).
  - Edges: belongs-to, works-with, documents, and replaces (a dashed line in the exclude colour).
- **Navigation:** this view must be very easy to move through.
  - Drag to orbit, scroll to zoom, and click a node to fly the camera to it with an eased move. Auto-orbit runs only while the pointer is away from the canvas.
  - On-screen controls do the same: orbit left and right, tilt up and down, zoom in and out, back to overview, and an auto-orbit toggle.
  - A "Path" breadcrumb at the top records where you've travelled (up to 6 steps), and each step is clickable to go back.
  - The neighbourhood control (1 hop, 2 hops, Everything) fades nodes beyond that many steps from the focus to 13% opacity.
  - Labels are always shown for the focus, its direct neighbours and the families. Other labels appear on hover.
  - Depth cues: closer nodes are bigger and more opaque, farther ones smaller and fogged.
- **Side panels:**
  - Left: a "Fly to" search with results, jump buttons for each family, and the same facet filters, which remove nodes from the graph.
  - Right: the focus card (type, name, status or source, lifecycle) and its connections grouped as Part of, About, Works with, Replaces, Products and Related content. Each connection is a button that travels there.
- **Implementation:** the mockup projects 3D with CSS. Build the real view with WebGL, for example three.js, react-three-fiber or 3d-force-graph, and keep the same interactions and visual encoding. It must stay usable at around 1,000 nodes, so use instancing and show labels only for the focus and its neighbourhood.

### Watchlist and alerts (`Watchlist.dc.html`)
- **Watched products:** a list of cards. Each card shows the status glyph, the name, the family, the current status, the next milestone with a relative time (or "since …" when nothing is announced), a warning line when an announced date has moved, and an unwatch button. You add products with a picker and a "Watch" button.
- **"What changed" feed:** shows changes for watched products only, filtered with tabs (All, Status, Dates, New content) that show counts. Unread items have a tint and a "New" tag, and there is a "Mark all as read" button.
- **Alert rules:** five switches: status changes, an announced date moves, new Microsoft content, new community content, and retirement reminders 90, 30 and 7 days before.
- **Delivery:** email frequency (Instant, Daily, Weekly, Off), a Microsoft Teams channel webhook and an RSS feed. Alerts respect hidden sources.

## 4. Data model

```ts
type Stage = 'private' | 'public' | 'ga' | 'retire';
interface Product {
  id: string; name: string; family: FamilyId;
  stages: Partial<Record<Stage, { date: string /* ISO */; confirmed: boolean }>>;
  dateHistory: { stage: Stage; from: string; to: string; changedAt: string }[];   // drives "date moved"
  replaces?: string[]; worksWith?: string[];
}
interface RelatedItem {
  id: string; productIds: string[]; type: 'doc' | 'blog' | 'code' | 'video' | 'community';
  title: string; url: string; source: string /* domain */; isMicrosoft: boolean; publishedAt: string;
}
interface Milestone { productId: string; stage: Stage; date: string; planned: boolean } // derived
interface ChangeEvent { id: string; productId: string; kind: 'status' | 'date' | 'content'; at: string; text: string; relatedItemId?: string }
```

A product's current status is its latest stage dated on or before today. A milestone is planned when its date is after today.

## 5. Out of scope for this design

The design does not cover data collection and source crawling, authentication, or how saved views are stored. It also does not show light theme or mobile-specific layouts beyond the stacking behaviour above.

---

© 2026 Alexander Meijers. All rights reserved. See [LICENSE](../LICENSE).
