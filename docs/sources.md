# Data sources: verified 2026-12-05

All requests were made on 2026-12-05 with `User-Agent: MicrosoftPreviewRadar/0.1`, and none needed authentication. The samples in [`source-samples/`](source-samples/) are trimmed copies of the real responses, picked to cover every status, date shape and quirk listed below. The mapper unit tests will run against these files.

## Summary

| #   | Source                                                                                    | Status on 2026-12-05                                    | Use in app                                        |
| --- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------- |
| 1   | Copilot Roadmap (formerly M365 roadmap, then "AI at Work") JSON                           | ✅ Works, URL unchanged                                 | Primary                                           |
| 2   | Azure Updates v2 JSON                                                                     | ✅ Works                                                | Primary                                           |
| 2b  | Azure Updates v2 RSS                                                                      | ✅ Works, but only a weaker subset of the JSON          | Not used                                          |
| 3   | Dynamics 365 / Power Platform release planner API                                         | ❌ **Retired** (redirects to the Copilot Roadmap)       | Dropped; covered by source 1                      |
| 4a  | Fabric roadmap                                                                            | ✅ Works through an undocumented JSON template          | Primary                                           |
| 4b  | Fabric "features currently in preview" table                                              | ⚠️ **Moved** to the Fabric _What's new_ page            | Primary (scrape)                                  |
| S1  | Learn "What's new" pages (Entra, Intune, Defender XDR, Purview, Sentinel, Copilot Studio) | ✅ Work (Intune URL moved)                              | Secondary (scrape)                                |
| S2  | Windows Server "What's new"                                                               | ⚠️ Static WS2025 doc, not a preview feed                | Replace with Windows Insider RSS (Server posts)   |
| S3  | Windows Insider blog RSS                                                                  | ✅ Works                                                | Secondary                                         |
| S4  | GitHub changelog RSS                                                                      | ✅ Works, 10 items per page                             | Secondary                                         |
| S5  | Edge release notes (Beta) + Edge updates API                                              | ✅ Work                                                 | Secondary                                         |
| S6  | Frontier program page                                                                     | ⚠️ Marketing page, geo-redirected, only 1 featured item | Program-level enrichment only, not an item source |
| X   | MRC MCP server                                                                            | ✅ Works (`initialize`, `tools/list`)                   | Exploration only, not used by the app             |
| G   | Graph Message Center                                                                      | Not tested (needs tenant auth)                          | Documented extension point, feature flag off      |

### Changes compared with the spec

1. **The M365 roadmap has been renamed twice.** It was renamed "AI at Work Roadmap" on 2026-08-25 (MC1461528), and Learn now calls it the **"Microsoft Copilot Roadmap"**. The API URL `…/api/v1/m365` is unchanged. In the UI the source will be labelled "Copilot Roadmap", but the internal source id stays `m365`.
2. **The release planner is gone.** `aka.ms/ReleasePlans/Planner/API/AllPlans` redirects (301 → `experience.dynamics.com/allreleaseplans` → `microsoft.com/…/microsoft-365/roadmap`). MC1461529 confirms the Release Planner retired on 2026-11-15, and that items with a preview or GA date on or after 2026-06-01 moved to the roadmap. The roadmap feed already holds **671 Dynamics 365 and Power Platform items**. So there is **no `powerplatform` adapter**. Instead, the `m365` mapper assigns `productFamily` by product tag (Dynamics 365 → "Dynamics 365", Power Apps/Automate/Pages/Dataverse/Copilot Studio → "Power Platform"). This removes the need to deduplicate. The `powerplatform` source value stays in the union only so archived release plans could be imported later.
3. **The Fabric preview table moved.** `learn.microsoft.com/fabric/fundamentals/preview` (and `/get-started/preview`) now only explains how to enable previews: Admin portal › Tenant settings, with the Fabric admin role. That text feeds the Fabric enrichment rule. The feature table is now the `#features-currently-in-preview` section of `learn.microsoft.com/en-us/fabric/fundamentals/whats-new`.
4. **The Intune "What's new" page moved** to `learn.microsoft.com/en-us/intune/whats-new/` (the old URL redirects). There is also a useful **"In development"** page at `/intune/whats-new/in-development`, which maps to stage `private-preview`/`unknown` with no dates.
5. **Windows Server:** the "What's new" page is a static description of WS2025, not a stream of previews. Windows Server preview builds are announced as Windows Insider posts, so those come from S3 (filtered on "Windows Server").
6. **Frontier:** there is no structured feature list. `adoption.microsoft.com/…/frontier-program` redirects to a localised `microsoft.com/{locale}/copilot/resources/frontier-program`, and the `/en-us/microsoft-365/copilot/frontier-program` URL returns a bot-block page. The program page will only be used for the `m365` enrichment rule ("Join the Frontier program"), not as an item source.
7. **RSS for Azure is not needed.** The RSS feed holds the latest 200 items, with truncated descriptions and no availability dates. The JSON API returns everything (10,251 items) and supports `$filter`.

### What the implementation does differently from the proposals below (Phases 1–5)

The proposals further down were written in Phase 0. While building the adapters against the full data, these changed:

1. **`planned` stage (approved).** Copilot Roadmap `In development` items whose preview date hasn't started, and Fabric rows that aren't `Shipped`, map to `planned` instead of `private-preview`. Only explicit private-preview signals give `private-preview`: Azure `In development`, `Private Preview:` titles, and "private/technical preview" wording.
2. **Azure legacy posts.** 986 older posts have neither a status nor a title prefix. Their stage comes from date rings or retirement wording, which brings "unknown" to 0. When the title and the status disagree, the title wins, because Microsoft updates it on stage changes.
3. **`moreInfoLinks` is a list**, because some roadmap items carry several "more info" URLs.
4. **Learn pages use one configurable parser** (`api/src/adapters/learn.ts`): heading entries (Entra, Intune, Sentinel), bullet entries (Defender XDR, Purview, Copilot Studio, Edge) or table rows (Fabric). The section heading gives the date (month, "Week of …" or "Version …: date"), and labels such as "(Preview)", "Public Preview -" or "In preview:" give the stage. Purview's "Updated:" bullets are documentation changes, so they are skipped. The `updated_at` shortcut isn't used, because the page has to be downloaded to read it, and parsing is cheap.
5. **Edge.** The Beta release notes page (Feature updates and Announcements only, not the policy lists) is the `edge` source. The Edge updates API isn't used, because it lists version numbers and no features.
6. **Windows Insider.** Feature posts ("… now available to Windows Insiders") become items. The weekly "Announcing new builds" posts are skipped, because they bundle many changes and aren't single previews. Only about 1 in 6 posts is kept (51 of about 300).
7. **Windows Insider and the GitHub changelog never mark items as removed**, because older posts simply drop off the end of the feeds.
8. **Learn date semantics.** An entry's section date is when Microsoft announced it, stored as `announced`. It is also stored as `previewStart` or `gaDate`, depending on the stage. Fabric "currently in preview" rows and Intune "In development" items have no dates; they are listed in the table, not drawn on the timeline.

Live results on 2026-12-05:

| Source           | Items  | Requests |
| ---------------- | ------ | -------- |
| Copilot Roadmap  | 2,445  | 1        |
| Azure Updates    | 10,251 | 103      |
| Fabric roadmap   | 1,078  | 17       |
| Learn            | 966    | 8        |
| Edge             | 143    | 1        |
| Windows Insider  | 51     | 1        |
| GitHub changelog | 100    | 10       |

---

## 1. Microsoft Copilot Roadmap (`m365`)

- **URL:** `https://www.microsoft.com/releasecommunications/api/v1/m365`
- **Item page:** `https://www.microsoft.com/microsoft-365/roadmap?id={id}`
- **Format:** JSON (OData v4 service, `odata.metadata=minimal`). With no parameters it returns a **plain array** of every item (2,445 items, about 3.5 MB), with no envelope and no paging.
- **OData support (tested):** `$top`, `$orderby=modified desc` and `$filter=modified gt 2026-11-25T00:00:00Z` work (the filter returned 229 items). `$count` is silently ignored.
- **Auth:** none. **Rate limits:** none documented and no rate-limit headers returned. Usage is subject to the Microsoft API Terms of Use.
- **Caching:** `Cache-Control: s-maxage=1800`. No `ETag` or `Last-Modified`, and `If-Modified-Since` still returns 200. **Strategy:** a full fetch once a day, plus incremental `$filter=modified gt {lastRun}` on the 6-hourly runs.
- **Sample:** [`m365-roadmap.sample.json`](source-samples/m365-roadmap.sample.json)

| Field                              | Type           | Notes                                                                                                                                                  |
| ---------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`                               | number         | Stable roadmap ID                                                                                                                                      |
| `title`                            | string         | Usually `"<Product>: <feature>"`                                                                                                                       |
| `description`                      | string         | Plain text **or** HTML (1,373 of 2,445 contain tags); up to about 8.6k characters                                                                      |
| `moreInfoLink`                     | string \| null | May be `"TBD"`, a bare `aka.ms/...` without a scheme, or have trailing spaces                                                                          |
| `publicDisclosureAvailabilityDate` | string         | **The GA / target date.** Always `"<Month> CY<yyyy>"` → month precision                                                                                |
| `publicPreviewDate`                | string         | `""` (1,626 items) or `"<Month> CY<yyyy>"` → month precision                                                                                           |
| `created`, `modified`              | string         | ISO date-time **without a time zone** (treat as UTC)                                                                                                   |
| `status`                           | string         | `In development` (1,073), `Launched` (1,101), `Rolling out` (266), `Cancelled` (5)                                                                     |
| `publicRoadmapStatus`              | string         | Always `"Include this month"`; ignored                                                                                                                 |
| `locale`                           | null           | Ignored                                                                                                                                                |
| `tags[]`                           | `{tagName}`    | A flat union of the `tagsContainer` values                                                                                                             |
| `tagsContainer.products[]`         | `{tagName}`    | e.g. `Microsoft Teams`, `Dynamics 365 Sales`, `Power Apps` (about 60 distinct)                                                                         |
| `tagsContainer.cloudInstances[]`   | `{tagName}`    | `Worldwide (Standard Multi-Tenant)`, `GCC`, `GCC High`, `DoD`                                                                                          |
| `tagsContainer.releasePhase[]`     | `{tagName}`    | `General Availability`, `Preview`, `Targeted Release`, `Targeted Release (Entire Organization)`, `Targeted Release (Select People)`, `Current Channel` |
| `tagsContainer.platforms[]`        | `{tagName}`    | `Web`, `Desktop`, `Mac`, `Android`, `iOS`, `Teams and Surface Devices`, `Developer`, `Mobile`, `Linux`                                                 |

**Stage mapping (proposed):** `Cancelled` → `cancelled`; `Launched` → `ga`; `Rolling out` → `rolling-out`. For `In development`, the result is `public-preview` if `publicPreviewDate` is in the past and the GA date is in the future, otherwise `private-preview`. Without a preview date it is `private-preview` ("in development"). The roadmap has no retirement status.
**Dates:** `previewStart` = `publicPreviewDate`; `gaDate` (and `rolloutStart` while rolling out) = `publicDisclosureAvailabilityDate`; precision is `month`.

## 2. Azure Updates (`azure`)

- **URL:** `https://www.microsoft.com/releasecommunications/api/v2/azure`
- **Item page:** `https://azure.microsoft.com/updates?id={id}`
- **Format:** JSON OData v4 envelope `{ "@odata.context", "@odata.nextLink"?, "@odata.count"?, "value": [...] }`. **The page size is capped at 100** (`$top=500` still returns 100, plus a nextLink). There are **10,251 items in total**, which is about 103 pages for a full sync.
- **Paging gotcha:** `@odata.nextLink` points at the internal host `relcomms-prod-dagnegedescbeefs.b02.azurefd.net`. The adapter must rebuild the URL from `$skip` against the public `www.microsoft.com` base instead of following the link.
- **OData support (tested):** `$count=true`, `$top`, `$skip`, `$orderby=modified desc`, `$filter` on `status`, `modified`, and `contains(title,'…')`.
- **Auth:** none. **Rate limits:** none documented or seen. **Caching:** `s-maxage=1500`, no ETag. **Strategy:** a full sync weekly, and incremental `$filter=modified gt {lastRun}&$orderby=modified desc` (249 items changed in the last month).
- **Sample:** [`azure-updates.sample.json`](source-samples/azure-updates.sample.json)

| Field                               | Type                                     | Notes                                                                                                                                                                   |
| ----------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                | string                                   | Numeric string (e.g. `"582683"`) for new items; a **slug** for legacy items (e.g. `"2021-azure-hitrust"`)                                                               |
| `title`                             | string                                   | Has a stage prefix: `Generally Available:`, `Public Preview:`, `Private Preview:`, `Limited Preview:`, `Retirement:`, `Announcing:`, and typos such as `Pulic Preview:` |
| `description`                       | string                                   | HTML; contains **Outlook Safelinks-wrapped URLs** (`nam06.safelinks.protection.outlook.com/?url=…`) that must be unwrapped                                              |
| `status`                            | string \| null                           | `Launched` (5,131), `In preview` (3,286), `In development` (148), **`null` (1,686)**: retirements and announcements                                                     |
| `generalAvailabilityDate`           | `"yyyy-MM"` \| null                      | Month precision                                                                                                                                                         |
| `previewAvailabilityDate`           | `"yyyy-MM"` \| null                      | Month precision                                                                                                                                                         |
| `privatePreviewAvailabilityDate`    | `"yyyy-MM"` \| null                      | Month precision                                                                                                                                                         |
| `availabilities[]`                  | `{ring, year, month}`                    | `ring` ∈ `General Availability`, `Preview`, `Private Preview`, `Retirement`, `Effective`. **This is the only place a retirement date appears.**                         |
| `products[]`, `productCategories[]` | string[]                                 | e.g. `["Azure Monitor"]`, `["DevOps","Management and governance"]`                                                                                                      |
| `tags[]`                            | string[]                                 | e.g. `Features`, `Retirements`, `Announcement`, `Compliance`, `Microsoft Ignite`                                                                                        |
| `created`, `modified`               | ISO date-time (UTC, 7 fractional digits) |                                                                                                                                                                         |
| `locale`                            | null                                     |                                                                                                                                                                         |

**Stage mapping (proposed):** `In development` → `private-preview`. `In preview` → `public-preview` (the `Limited Preview:` title prefix stays public-preview but gets a `limited` tag). `Launched` → `ga`. For `null`: if the title starts with `Retirement:` or the `Retirements` tag is present, the stage is `retiring` with `retirementDate` taken from the `Retirement` ring; otherwise (`Announcing:`/`Effective`) it is `ga`.

### 2b. Azure Updates RSS (not used)

`https://www.microsoft.com/releasecommunications/api/v2/azure/rss` returns RSS 2.0 with the latest 200 items (`ttl` 1440). Status is the first `<category>` and is also prefixed to the title as `[In preview]`. The description is truncated to about 250 characters, and there are no availability dates. Sample: [`azure-updates.rss.sample.xml`](source-samples/azure-updates.rss.sample.xml).

## 3. Dynamics 365 / Power Platform release planner: retired

`https://aka.ms/ReleasePlans/Planner/API/AllPlans` → 301 → `https://experience.dynamics.com/allreleaseplans` → `https://www.microsoft.com/{locale}/microsoft-365/roadmap` (HTML). `experience.dynamics.com/releaseplans/api/allplans` returns 404. See the "Changes compared with the spec" section above. There is no sample, because there is no API left.

## 4a. Fabric roadmap (`fabric`)

- **Page:** `https://roadmap.fabric.microsoft.com/` is a Power Pages portal that renders in the browser.
- **Product list:** this is _not_ an API. It is inlined in the page HTML as `ProductFamily.id = "<guid>"; ProductFamily.name = "<name>"; ProductFamily.queryString = "<slug>";`. There are 16 products (Data Factory, Data Engineering, Power BI, Real-Time Intelligence, IQ, Fabric apps, …). Sample: [`fabric-products.sample.json`](source-samples/fabric-products.sample.json)
- **Items:** `GET https://roadmap.fabric.microsoft.com/fabric-json/?productId={guid}` (the same call the page's own JS makes). It returns 1,149 items across 16 calls.
- **Item page:** `https://roadmap.fabric.microsoft.com/?product={queryString}&releaseItem={ReleaseItemID}`
- **Format:** JSON `{"results":[…]}` served as `text/html`. **It is not always valid JSON**: it contains raw control characters inside strings and invalid escapes such as `\_` (Markdown escaping). The site's own JS works around this too. Parse it with `text.replace(/[\u0000-\u001f]/g,' ').replace(/\\(?!["\\/bfnrtu])/g,'')`. Sample (verbatim, quirks kept): [`fabric-roadmap.raw.sample.txt`](source-samples/fabric-roadmap.raw.sample.txt)
- **Auth:** none (anonymous portal). **Caching:** `no-cache, no-store`, so we cache ourselves: 16 calls per run with a 1 s pause between them. **Fragility:** high, because this is an undocumented portal template. The adapter must fail soft and alert.

| Field                                  | Notes                                                                                                                |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `ReleaseItemID`                        | GUID, stable                                                                                                         |
| `FeatureName`, `FeatureDescription`    | Description is **Markdown** (`**`, `* ` lists, `\_`), not HTML                                                       |
| `ReleaseDate`                          | Always `"Q<n> <yyyy>"` → **quarter precision** (calendar quarter, which matches the semester labels)                 |
| `ReleaseType` / `ReleaseTypeValue`     | `Public preview` (578500001) / `General availability` (578500002)                                                    |
| `ReleaseStatus` / `ReleaseStatusValue` | `Planned` (457530001) / `Shipped`                                                                                    |
| `ReleaseSemester`                      | Old wave names (`2026 Wave 1 (Rubidium) (Public)`) **and** new continuous labels (`FY27 Q3 (Jan-Mar 2027) [Public]`) |
| `ProductID`, `ProductName`             | Fabric workload                                                                                                      |
| `isPublishExternally`                  | Always `"true"`                                                                                                      |

**Stage mapping (proposed):** `Shipped`+`General availability` → `ga`. `Shipped`+`Public preview` → `public-preview`. `Planned` → `private-preview`, the same as "In development" in M365 and Azure, with the date stored as `previewStart` or `gaDate` depending on `ReleaseType`. If the GA row is planned but the preview row has shipped, the merged item stays `public-preview` with a future `gaDate`. Each Fabric row is one _release event_. The same feature often has a separate preview row and GA row, so the mapper merges rows by normalised `FeatureName`+`ProductID` into one item with `previewStart` and `gaDate`.

## 4b. Fabric "features currently in preview" (`learn`, Fabric)

- **URL:** `https://learn.microsoft.com/en-us/fabric/fundamentals/whats-new` (section `#features-currently-in-preview`). `updated_at` 2026-12-05.
- **Format:** HTML. Table 1 has about 188 rows with columns _Feature_ / _Learn more_, and each feature name ends with `(Preview)`. Table 2 has about 110 rows of _Month_ / _Feature_ / _Learn more_, the recent GA/preview announcements by month.
- **Dates:** table 1 has none (stage `public-preview`, no date). Table 2 has month precision.
- **Sample:** [`learn-fabric-whats-new.sample.html`](source-samples/learn-fabric-whats-new.sample.html) (first 15 rows per table)

---

## Secondary sources

All Learn pages are HTML with `<meta name="updated_at">` (use it as a cheap change check: skip parsing when it hasn't changed) and `original_content_git_url` pointing to **private** `-pr` repos, so the Markdown source can't be used. No auth. Learn sends normal CDN caching headers. Fetch at most every 6 hours, with a 1 s pause between pages.

| Source                  | URL                                                                                                                                                    | Structure                                                                                                               | Stage signal                                                                             | Dates             | Sample                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------- |
| Entra                   | `learn.microsoft.com/en-us/entra/fundamentals/whats-new`                                                                                               | `h2` month → `h3` "`<Type> - <title>`", then **Type:**, **Service category:**, **Product capability:** labels           | `h3` prefix `Public Preview` / `General Availability` / `Plan for change` / `Deprecated` | month (from `h2`) | [entra](source-samples/learn-entra-whats-new.sample.html)                                            |
| Intune                  | `learn.microsoft.com/en-us/intune/whats-new/`                                                                                                          | `h2` "Week of …" → `h3` category → `h4` item                                                                            | text mentions "(preview)"; most items are GA                                             | day (week start)  | [intune](source-samples/learn-intune-whats-new.sample.html)                                          |
| Intune in development   | `learn.microsoft.com/en-us/intune/whats-new/in-development`                                                                                            | `h2` category → `h3` item                                                                                               | all are "in development"                                                                 | none              | [in-dev](source-samples/learn-intune-in-development.sample.html)                                     |
| Defender XDR            | `learn.microsoft.com/en-us/defender-xdr/whats-new`                                                                                                     | `h2` month → bullet list                                                                                                | "(Preview)" / "is now generally available" in the text                                   | month             | [defender](source-samples/learn-defender-xdr-whats-new.sample.html)                                  |
| Purview                 | `learn.microsoft.com/en-us/purview/whats-new`                                                                                                          | `h2` month → `h3` solution → bullets with **In preview** / **General availability (GA)** / **New** / **Updated** labels | explicit labels                                                                          | month             | [purview](source-samples/learn-purview-whats-new.sample.html)                                        |
| Sentinel                | `learn.microsoft.com/en-us/azure/sentinel/whats-new`                                                                                                   | `h2` month → `h3` item (`(Preview)` suffix)                                                                             | title suffix                                                                             | month             | [sentinel](source-samples/learn-sentinel-whats-new.sample.html)                                      |
| Copilot Studio          | `learn.microsoft.com/en-us/microsoft-copilot-studio/whats-new`                                                                                         | `h3` month → bullet list                                                                                                | "(preview)" in the text                                                                  | month             | [copilot-studio](source-samples/learn-copilot-studio-whats-new.sample.html)                          |
| Edge Beta release notes | `learn.microsoft.com/en-us/deployedge/microsoft-edge-relnote-beta-channel`                                                                             | `h2` "Version x: <date>" → `h3` Feature updates/Policy updates                                                          | Beta channel → `public-preview`                                                          | day               | [edge-beta](source-samples/learn-edge-beta-relnotes.sample.html)                                     |
| Edge updates API        | `https://edgeupdates.microsoft.com/api/products` (JSON)                                                                                                | `[{Product: Stable/Beta/Dev/Canary, Releases:[{ProductVersion, PublishedTime, Platform, …}]}]`                          | channel                                                                                  | day               | [edge-api](source-samples/edge-updates-api.sample.json)                                              |
| Windows Insider         | `https://blogs.windows.com/windows-insider/feed/` (RSS 2.0, 300 items, about 3 MB, `content:encoded` with the full post)                               | build announcements; feature posts ("… (Preview) now available to Windows Insiders")                                    | `insider-channel`                                                                        | day (`pubDate`)   | [insider](source-samples/windows-insider.rss.sample.xml)                                             |
| GitHub changelog        | `https://github.blog/changelog/feed/` (→ `blog.github.com`); **10 items per page**, page with `?paged=N` until `lastRun`; label feeds ignore the label | title contains "public preview" / "technical preview" / "generally available"                                           | title                                                                                    | day               | [github](source-samples/github-changelog.rss.sample.xml)                                             |
| Windows Server          | `…/windows-server/get-started/whats-new-windows-server-2025`                                                                                           | static feature doc                                                                                                      | none                                                                                     | none              | [ws2025](source-samples/learn-windows-server-2025-whats-new.sample.html): **not used**; see change 5 |
| Frontier                | `https://www.microsoft.com/en-us/copilot/resources/frontier-program`                                                                                   | marketing page                                                                                                          | none                                                                                     | none              | [frontier](source-samples/frontier-program.sample.html): enrichment only                             |

Secondary items are **announcements**, not roadmap entries. Most have one date (the announcement month or day), so they will be drawn as **points** on the timeline.

---

## Sources added on 2026-12-07

Checked on 2026-12-07 for public, Microsoft-published sources the radar didn't read yet.

| Source                              | Id                                 | URL                                                                                                                              | Structure                                                                                                                                                                                             | Stage and dates                                                                                                                                                                                                                                                                                                                                       | Sample                                                                                                                             |
| ----------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Microsoft 365 Copilot release notes | `learn` (`m365-copilot`)           | `learn.microsoft.com/en-us/copilot/microsoft-365/release-notes`                                                                  | `h2` release date → `h3` product → one bullet per feature: **bold title** `[Windows, Web]`, then Details/What changed/Why…                                                                            | `ga` (released), unless the title says preview; day of the `h2`                                                                                                                                                                                                                                                                                       | [copilot](source-samples/learn-m365-copilot-release-notes.sample.html)                                                             |
| Windows deprecated features         | `learn` (`windows-deprecated`)     | `learn.microsoft.com/en-us/windows/whats-new/deprecated-features`                                                                | one table: Feature / Details and mitigation / Deprecation announced                                                                                                                                   | `retiring`; the announcement day. Rows dated by a Windows version (1703…21H1) are left out                                                                                                                                                                                                                                                            | [deprecated](source-samples/learn-windows-deprecated.sample.html)                                                                  |
| Windows message center              | `learn` (`windows-message-center`) | `learn.microsoft.com/en-us/windows/release-health/windows-message-center`                                                        | "Recent announcements" table (no `<thead>`; the first row holds the headings): Message (**bold title**, a heading anchor, then the post; the cell `id` is the post id) / Date (`2026-12-07 10:00 PT`) | from the title: preview, retirement/end of support/deprecation → `retiring`, "Take action"/"Prepare for"/hardening/enforcement → `planned`, else `ga`; day. Routine posts are skipped: monthly security and preview updates, out-of-band fixes, Office Hours, "news you can use" recaps, 30/60/90-day reminders, time zone guidance, blogs and guides | [windows-mc](source-samples/learn-windows-message-center.sample.html)                                                              |
| Azure DevOps features timeline      | `learn` (`azure-devops`)           | `learn.microsoft.com/en-us/azure/devops/release-notes/features-timeline`                                                         | "Azure DevOps Services" table: Timeframe (a `rowspan` over its rows) / Feature (linked to its own roadmap page) / Area                                                                                | `planned` with the quarter as GA date; "(public preview)" in the name makes it a preview date, `public-preview` once the quarter has begun; "Retire…"/"Deprecate…" → `retiring`; "Future" rows have no date                                                                                                                                           | [devops](source-samples/learn-azure-devops-timeline.sample.html)                                                                   |
| Microsoft Lifecycle                 | `lifecycle`                        | `learn.microsoft.com/en-us/lifecycle/end-of-support/end-of-support-<year>`, this year and next                                   | tables per policy; the Product cell lists several products, one link per line                                                                                                                         | `retiring` with `retirementDate`. Only Product Retirements, End of Servicing and End of Support: "Moving to Extended Support" is not an end, and "Additional Azure Changes" repeat Azure Updates. The family is guessed from the product name                                                                                                         | [2026](source-samples/lifecycle-end-of-support-2026.sample.html), [2027](source-samples/lifecycle-end-of-support-2027.sample.html) |
| Microsoft Graph changelog           | `graph`                            | `https://developer.microsoft.com/en-us/graph/changelog/rss` (RSS 2.0, about 2,800 entries back to 2019, about 5 MB, no `<link>`) | per entry: title = API area ("Mail"), categories `Prod`/`prd` or `Review` and `beta`/`v1.0`, description = one `<div>` per schema change                                                              | beta → `public-preview`, v1.0 → `ga`, only removals → `retiring`; day. Only live (`Prod`) entries of the last 12 months; the title is the area plus the most telling change                                                                                                                                                                           | [graph](source-samples/graph-changelog.rss.sample.xml)                                                                             |

Checked and **not used**:

- **Dynamics 365 and Power Platform release plans on Learn**: archived under `/previous-versions/` (2026 wave 1 was the last; there is no wave 2). Their features moved to the Copilot Roadmap, which the radar already reads (638 Dynamics 365 and Power Platform items on 2026-12-07). See change 2 above.
- **Copilot Roadmap v2 API** (`…/api/v2/m365`): the same 2,439 items with the same preview and GA months as v1, only in another shape. No reason to switch.
- **Release notes that carry a roadmap ID**: about 410 of the 670 Copilot release notes repeat a Copilot Roadmap item, so they are skipped rather than shown twice.
- **Teams public preview** (`learn.microsoft.com/en-us/microsoftteams/public-preview-doc-updates`): explains how to turn preview on; the feature list is on Tech Community.
- **Microsoft 365 Message Center**: no public Microsoft source. Microsoft's release-communications API and MCP server only carry the roadmap and Azure Updates, and Graph needs a tenant sign-in. Third-party archives (such as mc.merill.net, which reads Microsoft 365 test tenants) exist but are not Microsoft; left out for now (decided 2026-12-08). The **Windows** message center is public and is read (above).
- **Tech Community and DevBlogs feeds**: blog posts without a status or dates. They are used for related content, not as features.

## MRC MCP server (exploration only)

- **Endpoint:** `https://www.microsoft.com/releasecommunications/mcp`, Streamable HTTP, no auth ([docs](https://learn.microsoft.com/microsoft-365/admin/manage/mrc-mcp)). `initialize` returns `serverInfo.name = "ReleaseCommunicationsApi"`, protocol `2025-06-18`.
- **Live tools** (the names differ from the docs): `get_recent_m365_roadmaps(filter, search, skip, include_facets)`, `get_m365_roadmap_by_id(id)`, `get_recent_azure_updates(filter, search, skip, include_facets)`, `get_azure_update_by_id(id)`. The list tools return 50 items per call with truncated descriptions. Sample: [`mrc-mcp-tools.sample.json`](source-samples/mrc-mcp-tools.sample.json)
- To use it in Claude Code: `claude mcp add --transport http mrc-mcp https://www.microsoft.com/releasecommunications/mcp` (it becomes available in the _next_ session).
- The production app does not use it. It calls the REST endpoints above.

## Microsoft Graph Message Center (extension point, off)

`GET https://graph.microsoft.com/v1.0/admin/serviceAnnouncement/messages`, an app registration with **ServiceMessage.Read.All** (application), and the client-credential flow. Not tested, because it is tenant-specific. It will be implemented as a `SourceAdapter` behind `FEATURE_MESSAGE_CENTER=false`, with the secret as a Key Vault reference. The `services`, `category`, `actionRequiredByDateTime` and `details[]` fields would map to `rolloutStart`/`retirementDate`.

## Politeness rules for all adapters

- `User-Agent: MicrosoftPreviewRadar/<version> (+<repo-url>)`
- Use each source's `Cache-Control` max-age as a lower bound between fetches; never fetch more often than every 6 hours.
- Retry 3 times with exponential backoff and jitter on 429/5xx/network errors, and honour `Retry-After`.
- Run sources sequentially, pausing 1 s between paged or multi-call requests.

---

© 2026 Alexander Meijers. All rights reserved. See [LICENSE](../LICENSE).
