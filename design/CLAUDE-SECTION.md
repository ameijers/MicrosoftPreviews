## UI design (source of truth)

The UI must match the design in `design/`:
- Before you build or change any UI, read `design/DESIGN.md`, then the matching screen in `design/screens/`.
- Use only the colours, fonts, radii and sizes in `design/tokens.css`. Don't add new colours or one-off styles.
- Show status with both colour and glyph shape, never colour alone.
- Filters work the same way in every view: click to include, click again to exclude, click a third time to clear. Groups combine with AND. The full rules are in DESIGN.md §2.
- Filter state is shared across views and kept in the URL.
- The `.dc.html` files are mockups, not code. Rebuild them as components in this project's existing framework. Their `<script>` blocks hold sample data and show intended behaviour.
- Keep the existing data sources, API calls and business logic. Only the UI layer follows the design. If the data is missing something the design needs, say so in the PR. Don't invent data.
- When the design doesn't cover a case, follow the closest existing pattern and mention it in the PR description.

---

© 2026 Alexander Meijers. All rights reserved. See [LICENSE](../LICENSE).
