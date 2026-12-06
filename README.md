# Microsoft Preview Radar

Collects Microsoft product previews and roadmap items (private and public previews, rollouts, GA dates and
retirements) from public Microsoft sources, and shows them quarter by quarter, on a timeline and on a 3D
map of related features, with "how to get access" guidance and related documentation, samples and
articles for each feature.

The look and layout follow the Claude Design hand-off in [`design/`](design/): `DESIGN.md` (rules),
`tokens.css` (colours, type, spacing; imported as is), `screens/*.dc.html` (mockups) and
`REDESIGN-ISSUES.md` (the order of the work). It is dark only, and every status has a shape as well as
a colour.

**Layout:** a top bar (views, search with the `/` shortcut, source sync status, Save view, Export CSV),
a filter rail on the left (it folds into a "Filters" button on narrow screens), the view, and a detail
panel for the selected feature.

**Filters** are three-state: click once to include, again to exclude, a third time to clear. Values in a
group combine with OR (excludes always win), groups combine with AND, and each count ignores its own
group's filter. Every filter shows as a removable chip.

- **Lifecycle status:** planned, private preview, public preview, rolling out, generally available,
  retiring.
- **Product family:** a family, or a product within it (expand the family).
- **Related content:** documentation, blogs and announcements, code samples, community. With **Microsoft
  sources only** and the "hide this site" buttons, these filter the links in the detail panel.
- **Saved views:** four presets, plus views you save (kept in this browser's local storage).

**Views** (the view is the path; everything else is in the query string, so any view can be shared):

| Path         | View                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/`          | **Quarter:** every milestone (preview, rollout, GA, retirement) in one quarter, in lanes by family or by status, on a month grid with a line for today. A milestone known only to the month spans that month. Future milestones are dashed (planned).                                                                                                                                                                                                                                                                                                  |
| `/timeline`  | **Timeline:** 2024 to 2028, one row per feature grouped by family (groups fold), a bar segment per stage, a tick for retirement and a line for today. It opens on today. A zoom slider shows 5 years down to 6 months (`zoom=` months; Ctrl + wheel zooms around the pointer); an overview of milestones per quarter scrolls the track. Each family first shows 10 features, those with several stages and closest to today.                                                                                                                           |
| `/relations` | **Relations 3D:** families orbit the centre, features cluster around their family by meaning, and the selected feature's related content sits beside it. Drag to orbit, scroll to zoom, click to fly, or pick a family and a feature from the Go to dropdowns; a path of where you have been, a neighbourhood depth (1 hop, 2 hops, everything), Fly to search, camera buttons. Layout settings, kept in this browser: features drawn (150, 400 or 1,000), spacing (1–3×) and auto-rotate. Labels that would overlap are hidden; hover names any node. |
| `/compare`   | **Compare quarters:** two quarters side by side (`qa=`, `qb=`; by default the same quarter last year against this one). Tiles per milestone type with the change, the features that moved forward in both, both quarters' milestones by type (each links to the Quarter view) and a chart per family.                                                                                                                                                                                                                                                  |
| `/watchlist` | **Watchlist and alerts:** watched features with their next milestone and a warning when an announced date moved; what changed (status, dates, new content) with unread state; alert rules and delivery choices. Kept in this browser: alerts are not sent yet (see below).                                                                                                                                                                                                                                                                             |
| `/sources`   | Every source, its status, and a link to its items                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

The filter rail and the details panel can be resized by dragging their inner edge (or with the arrow keys on it; Home resets); the widths are kept in this browser.

**URL parameters:** `st`, `fam` and `rel` (repeated, one per value; a leading `-` means excluded, e.g.
`fam=-Azure`), `ms=1`, `hide` (a hidden site), `src` (a source id), `q`, `quarter=2026-Q4`,
`lanes=status`, `zoom=12` (timeline months on screen), `qa` and `qb` (the compared quarters) and `item` (the selected feature). Links from before the redesign (`?sel=…&stages=…&view=…`,
`/item/{id}`) are converted. The home page reopens the last view you used.

The milestone rules are in [`web/src/quarter.ts`](web/src/quarter.ts), the filters in
[`web/src/facets.ts`](web/src/facets.ts) and [`web/src/state.ts`](web/src/state.ts).

### Relationships and the 3D map

**Relations 3D** ([`web/src/relations.ts`](web/src/relations.ts)) draws families on an orbit, each
feature beside its family (placed within it by meaning, from the embedding map), and the selected
feature's related content beside the feature. Lines mean:

| Line      | Meaning                                                                                       |
| --------- | --------------------------------------------------------------------------------------------- |
| Part of   | Feature → its family                                                                          |
| Similar   | The two descriptions read alike (≥ 70%, up to 4 per feature; ≥ 65% and up to 8 for the focus) |
| Documents | Related content → the feature it is about                                                     |

The design's "works with" and "replaces" links have no source in the data, so "similar" takes their
place. When more than 1,000 features pass the filters, those with related content come first, then those
with a milestone closest to today; the selected feature and its neighbours are always drawn. The side
panel lists every connection, so the map is usable by keyboard and screen reader too.

### Watchlist and alerts

The watchlist ([`web/src/watch.ts`](web/src/watch.ts)) is built from data the API already serves:
each watched feature's history (stage and date changes recorded by ingestion), the milestones it has
reached in the last 12 months, and its related content dated in that time. Your source filters apply,
so hidden sites never show up. Entries from the last 14 days count as new until marked read.

There is no sign-in, so the watchlist, read state and alert settings are kept in this browser's local
storage, and nothing is sent. Sending alerts would need:

- Sign-in (Static Web Apps authentication) and a per-user container in Cosmos DB for the watchlist,
  read state and settings, behind `/api/me/watch`.
- A timer function that compares each ingestion's change events with every watchlist and the alert
  rules, plus retirement reminders 90, 30 and 7 days ahead.
- Email through Azure Communication Services (instant, daily or weekly digests).
- Teams: the channel webhook stored as a Key Vault secret per user (never in the browser or app
  settings), posted to from the function.
- RSS: `/api/feeds/{token}.xml` per user, with an unguessable token that can be reset.

How it is computed (`api/src/relations/`), after every ingestion:

1. Each new or changed item's title, products and summary are turned into a 384-number _embedding_
   with [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2), run
   **locally** on the WebAssembly build of ONNX Runtime. No text leaves the Functions app, and there
   are no native binaries to package. The first run embeds everything (about 15 minutes for 15,000
   items); later runs only embed what changed.
2. Exact nearest neighbours (cosine similarity) for every item, then a 3D layout with UMAP.
3. Vectors (int8, ~6 MB) and `graph.json` are stored in the `relations` blob container (locally
   `.data/relations/`), served by `GET /api/graph` and `GET /api/items/{id}/related`.

The model files (~23 MB) are downloaded by `npm run fetch:model` into `api/models/` (gitignored);
`npm run build` copies them and the WebAssembly runtime into the Functions package.

### Learn more: documentation, samples and articles per feature

The detail panel has a **Related content** section (called **Learn more** in the timeline and map drawer): links to what is already online about the feature,
each with a short plain-text excerpt, its site, date and how closely it matches. Links are grouped as
documentation, code samples, code and projects, training, articles, and questions and answers. Each link
is marked **Microsoft** or **Community**.

- **Which items:** active ones only (planned, private or public preview, rolling out) with a date in the
  last 12 months, about 2,200 items. Older or GA items show a note instead, to keep stale material out.
- **Where it searches** (all free, no keys needed):
  - Microsoft Learn search, for docs and training;
  - Microsoft Learn code samples;
  - Microsoft DevBlogs;
  - GitHub repositories (community ones need a few stars and recent activity);
  - Stack Overflow, answered questions only.
    The Sources page lists them too. Microsoft Tech Community is left out because its robots.txt disallows
    automated reading.
- **What's kept:**
  - Every hit is embedded with the same local model as the 3D map and compared with the feature's own
    description. Only close matches are kept, a few per kind; the cutoffs are in
    [`api/src/resources/select.ts`](api/src/resources/select.ts).
  - Landing pages and the item's own page are skipped.
  - Titles and excerpts are stored as plain text, and links are https only, on the expected sites.
- **Nothing found yet:** when a feature has fewer than 3 links, the panel also shows links found for its
  closest neighbours (≥ 60% similar) under **Similar, earlier work**.
- **When it runs:** an hourly timer checks what is due, for up to 15 minutes per run. A feature is due
  when it is new, its content changed, a source was never searched for it, or its links are 7 days old
  (3 days if nothing was found). Each site is paced politely, so the first fill takes about a day.
- **Where it's stored:** links go in one document, `resources.json.gz` in the `resources` blob container
  (locally `.data/resources/resources.json`). It is served by `GET /api/items/{id}/resources`, and
  `GET /api/resources` returns a compact index (kind, site, Microsoft or not, per item) for the filter
  counts.

> **Status:** Phases 0–6 are built. Everything is tested locally; deploying to Azure (`azd up`) is a step you
> start yourself (see [Deploy to Azure](#deploy-to-azure)).

## Architecture

```
 Microsoft sources ──► Azure Functions (Flex Consumption, Node 22) ──► Cosmos DB (serverless)
 (REST, RSS, Learn)     • timer: ingest every 6 h                     • items   (pk /productFamily)
                        • GET /api/items, /items/{id},                 • changes (pk /productFamily, TTL 400 d)
                          /products, /changes, /sources, /health       • state   (pk /id)
                        • raw snapshots ──► Blob Storage (raw/, lifecycle-managed)
                                 ▲
                                 │ linked backend (/api)
 Browser ──► Azure Static Web Apps (React + Vite)
```

Static Web Apps' built-in functions can't run timer triggers, so the API is a separate Functions app,
linked to the Static Web App as its backend. Linked backends need the SWA **Standard** plan.

The Functions app reaches Cosmos DB, Storage and Application Insights with its **managed identity**. Cosmos
and Storage have key access disabled, and no app setting holds a key or connection string. The only secret
the app can use (the optional Message Center client secret) lives in Key Vault, referenced from the app
settings.

## Repository layout

| Folder                         | Contents                                                                                      |
| ------------------------------ | --------------------------------------------------------------------------------------------- |
| `shared/`                      | `PreviewItem` model, stage/family constants, `FuzzyDate`, timeline span and filter helpers    |
| `api/src/adapters/`            | One `SourceAdapter` per source                                                                |
| `api/src/ingest/`              | Ingestion run, merge, history and change detection                                            |
| `api/src/storage/`             | `ItemStore`: `MemoryStore` (local, optional JSON file) and `CosmosStore`; Blob snapshot store |
| `api/src/enrichment/`          | `programs.json` "how to access" rules; optional Azure OpenAI pass                             |
| `api/src/relations/`           | Local embeddings, nearest neighbours and the 3D layout                                        |
| `api/src/resources/`           | "Learn more" link search, scoring and storage                                                 |
| `api/src/http-api/`            | The HTTP API, independent of Azure Functions                                                  |
| `api/src/functions/`           | Azure Functions entry point (HTTP and timer triggers)                                         |
| `api/src/dev/`, `api/src/cli/` | Local API server (no Core Tools needed), `ingest` and `fetch:sample` CLIs                     |
| `web/`                         | React front end                                                                               |
| `e2e/`                         | Playwright smoke and accessibility tests                                                      |
| `design/`                      | Claude Design hand-off: rules, tokens, mockups and screenshots                                |
| `infra/`                       | Bicep (`main.bicep`, modules, `env/dev.bicepparam`, `env/prod.bicepparam`)                    |
| `docs/`                        | [`sources.md`](docs/sources.md) and real responses in `source-samples/`                       |

## Sources

| Source                     | Id                | What becomes an item                                                                      |
| -------------------------- | ----------------- | ----------------------------------------------------------------------------------------- |
| Microsoft Copilot Roadmap  | `m365`            | Every roadmap item (M365, Dynamics 365, Power Platform, Security…)                        |
| Azure Updates              | `azure`           | Every update                                                                              |
| Fabric roadmap             | `fabric`          | Every feature (preview and GA rows merged)                                                |
| Microsoft Learn What's new | `learn`           | Entra, Intune (+ in development), Defender XDR, Purview, Sentinel, Copilot Studio, Fabric |
| Edge Beta release notes    | `edge`            | Feature updates and announcements                                                         |
| Windows Insider blog       | `windows-insider` | Feature posts (not the weekly build posts)                                                |
| GitHub changelog           | `github`          | Every post                                                                                |
| Message Center (optional)  | `message-center`  | Your tenant's posts, via Microsoft Graph; off by default                                  |

[`docs/sources.md`](docs/sources.md) covers each source in detail: URLs, formats, quirks, stage and date
mapping, and where the implementation differs from the spec.

In the app, the **Sources** page (`/sources`, linked in the header and footer) lists every source. For
each one it shows what it covers, how it's read, the addresses fetched, how many items it contributes,
when it was last updated and whether the last run failed. It also lists sources that are available but
switched off, and links to the table filtered to each source. The data comes from `GET /api/sources`,
which returns `{ intervalHours, fullSyncDays, sources: SourceInfo[] }` and never includes the internal
fetch markers.

## Local development

Prerequisites: **Node.js 22.12+** and npm 10+. Nothing else is needed for the default setup.

```bash
npm install

# 1. Fill a local store with real data (.data/store.json; Azure Updates takes ~2 minutes the first time)
npm run ingest

# 2. Start the API (http://localhost:7071/api) and the web app (http://localhost:5173)
npm run dev:api        # in one terminal
npm run dev:web        # in another
```

`STORAGE_MODE=memory` is the default. In memory mode the store is a JSON file in `.data/`, and raw
snapshots go to `.data/raw/`. Offline options:

- `npm run dev:seed -w @radar/api` serves the saved samples from `docs/source-samples` and makes no network calls.
- `POST http://localhost:7071/api/admin/ingest?force=true` runs an ingestion while the server is running.

### With Functions Core Tools and the SWA CLI (closer to Azure)

```bash
npm i -g azure-functions-core-tools@4 @azure/static-web-apps-cli
cp api/local.settings.sample.json api/local.settings.json   # gitignored
npm run start:func -w @radar/api       # bundles and runs the Functions host on :7071 (needs Azurite for the timer)
npm run dev:web
swa start http://localhost:5173 --api-devserver-url http://localhost:7071   # http://localhost:4280
```

### With the Cosmos DB emulator

Set `STORAGE_MODE=cosmos` and `COSMOS_ENDPOINT=https://localhost:8081`. Set `COSMOS_KEY` to the emulator's
well-known key from its start page. With a key, the store creates the database and containers itself; in
Azure, Bicep creates them and the app uses its managed identity. The emulator's certificate is self-signed,
so also set `NODE_TLS_REJECT_UNAUTHORIZED=0` for local runs only.

## Commands

```bash
npm run lint
npm run build            # typecheck shared+api, bundle the Functions app (api/deploy), build web (web/dist)
npm test                 # Vitest: shared, api (adapters run against docs/source-samples), web
npm run test:e2e         # Playwright: smoke flow + axe accessibility (light and dark), offline
npm run ingest -- [--force] [--full] [source…]   # also updates embeddings and the 3D map
npm run relations -- [--force]  # embeddings + 3D map only, for the current store
npm run resources -- [--limit N] [--minutes M] [--id <itemId>]  # "Learn more" links for what is due
npm run fetch:model             # download the embedding model into api/models (build does this too)
npm run fetch:sample -- <source> [--since YYYY-MM-DD] [--show N] [--out file.json]
```

## Configuration

App settings (Azure), `local.settings.json` (Core Tools) or environment variables (dev server):

| Setting                                            | Default     | Purpose                                                                  |
| -------------------------------------------------- | ----------- | ------------------------------------------------------------------------ |
| `STORAGE_MODE`                                     | `memory`    | `memory` or `cosmos`                                                     |
| `DATA_DIR`                                         | `.data`¹    | Memory mode: where `store.json` and raw snapshots are written            |
| `COSMOS_ENDPOINT`, `COSMOS_DATABASE`               | –, `radar`  | Cosmos DB (managed identity)                                             |
| `SNAPSHOT_ACCOUNT_URL`, `SNAPSHOT_CONTAINER`       | –, `raw`    | Blob Storage for raw snapshots (managed identity)                        |
| `INGEST_SOURCES`                                   | all         | Comma-separated subset of source ids                                     |
| `MIN_INTERVAL_HOURS`                               | `6`         | Minimum gap between fetches of a source (values below 6 are refused)     |
| `FULL_SYNC_DAYS`                                   | `7`         | Incremental sources get a full fetch (which detects removals) this often |
| `FEATURE_MESSAGE_CENTER`                           | `false`     | Ingest your tenant's Message Center (see below)                          |
| `FEATURE_AI_ENRICHMENT`                            | `false`     | Azure OpenAI "how to access" suggestions                                 |
| `FEATURE_RELATIONS`                                | `true`      | Embeddings, related items and the 3D map after each ingestion            |
| `RELATIONS_CONTAINER`                              | `relations` | Blob container for vectors and the graph (Azure)                         |
| `RELATIONS_TIME_BUDGET_MINUTES`                    | `20`        | Embedding stops after this and continues next run                        |
| `FEATURE_RESOURCES`                                | `true`      | Hourly "Learn more" link collection                                      |
| `RESOURCES_CONTAINER`                              | `resources` | Blob container for the collected links (Azure)                           |
| `RESOURCES_TIME_BUDGET_MINUTES`                    | `15`        | Link collection stops after this and continues next hour                 |
| `GITHUB_TOKEN`                                     | –           | Optional: faster GitHub searches (Key Vault reference, see below)        |
| `STACKEXCHANGE_KEY`                                | –           | Optional: Stack Exchange app key (not secret), 10,000 instead of 300/day |
| `MODEL_DIR`                                        | –           | Use model files from another folder                                      |
| `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_DEPLOYMENT` | –           | Needed with AI enrichment                                                |

¹ Set by the dev server and the ingest CLI. When unset, memory mode keeps everything in process memory only.

### Optional features

- **Message Center** (`FEATURE_MESSAGE_CENTER=true`):
  - **Access:** needs an app registration with the Microsoft Graph **ServiceMessage.Read.All** application permission.
  - **Settings:** set `GRAPH_TENANT_ID` and `GRAPH_CLIENT_ID`, and store the client secret in the environment's Key Vault as `graph-client-secret`. The app setting is a Key Vault reference, so the secret never appears in the repo or in app settings.
  - **Warning:** your tenant's posts then show on the site to anyone who can open it. Put the site behind Static Web Apps authentication first.
- **AI enrichment** (`FEATURE_AI_ENRICHMENT=true`):
  - **What it does:** for preview items that the `programs.json` rules can't place, Azure OpenAI extracts access steps from the item's own text. The prompt forbids inventing anything, and the result is shown as "AI suggestion; verify".
  - **Cost:** only new or changed items are sent, and at most `AI_MAX_ITEMS_PER_RUN` (25) per run.
  - **Access:** grant the Functions app's identity the **Cognitive Services OpenAI User** role on your Azure OpenAI resource. No key is used.
- **GitHub token for "Learn more"** (`azd env set RADAR_GITHUB_TOKEN true`):
  - **What it does:** GitHub allows 10 code searches a minute without a token and 30 with one. Without a token the search still works, only more slowly.
  - **Settings:** store a fine-grained token with no permissions (public repositories only) in the environment's Key Vault as `github-token`. `GITHUB_TOKEN` is then a Key Vault reference.

## Deploy to Azure

Prerequisites: the [Azure Developer CLI](https://aka.ms/azd) (`azd`) and a subscription where you can create
resource groups and role assignments.

```bash
azd auth login
azd env new radar-dev                    # environment name → resource group rg-radar-dev
azd env set AZURE_LOCATION westeurope    # a region with Functions Flex Consumption
azd up                                   # provision (Bicep) + deploy the API and the web app
```

Prod uses the same template with `azd env set RADAR_ENVIRONMENT_TYPE prod`. That gives longer retention,
continuous Cosmos backup, Key Vault purge protection and more scale. Without azd, use
`az deployment sub create -l westeurope -f infra/main.bicep -p infra/env/dev.bicepparam` and then deploy the
`api/deploy` folder and `web/dist` yourself.

After the first deploy, the timer fills the database within 6 hours. To fill it now, run the `ingestNow`
function from the portal (Functions app → Functions → ingestNow → Test/Run, method POST, query
`force=true`). It needs a function key.

**What gets created** (resource group `rg-<env>`):

- Static Web App (Standard)
- Functions app (Flex Consumption)
- Cosmos DB (serverless, keys disabled)
- Storage account (shared keys disabled)
- Key Vault (RBAC)
- Log Analytics and Application Insights (local auth disabled)

**Rough monthly cost for dev:** about $9 for the SWA Standard plan, plus small usage charges for Functions,
Cosmos serverless, Storage and Log Analytics.

### CI/CD (GitHub Actions)

- **`ci.yml`** runs on every push and pull request: lint, build, unit tests, the Playwright e2e and axe
  tests, and Bicep build and lint.
- **`deploy.yml`** runs `azd provision` and `azd deploy` on pushes to `main` (dev), or by hand for `prod`. It
  logs in to Azure with OpenID Connect, so GitHub stores no secret.

One-time setup:

1. Run `azd pipeline config`. It creates the federated credential and sets the `AZURE_*` variables.
2. Create GitHub environments `dev` and `prod`.
3. Add required reviewers to `prod`.

## Data model

See [`shared/src/types.ts`](shared/src/types.ts).

- **`stage`:** `planned` → `private-preview` → `public-preview` → `rolling-out` → `ga` → `retiring` (plus
  `cancelled` and `unknown`). `sourceStatus` keeps the raw status, so every mapping can be audited.
- **Dates** are `FuzzyDate`s that keep the source's precision (day, month, quarter, half, year). The app
  never makes a date more precise than the source gives; unparseable dates are left out. The roadmap
  shows dates with their own precision ("Q1 2027"), and the timeline draws approximate dates as hollow,
  dashed markers.
- **`productFamily`:** exactly one family per item (the Cosmos partition key). The family rules are shared
  across sources in [`productFamily.ts`](api/src/adapters/productFamily.ts).
- **`history` and change events:** stage, date, title and status changes are recorded on the item (last 50) and as change events (kept 400 days) for `/api/changes` and the "What's new" strip. The first load of
  a source records no "added" events.
- **New products:** each run compares the product names it sees with every name already stored (all
  sources, case-insensitive). A name seen for the first time becomes one `new-product` change event, and
  "What's new" shows it first with a "New product" badge. The event id is derived from the name, so a
  product is reported once only. A source's first load records none, like "added". Microsoft 365 names
  that match no rule in [`productFamily.ts`](api/src/adapters/productFamily.ts) fall back to "Microsoft
  365"; the event carries `familyByFallback: true` and the run logs it, so you can spot a product that
  needs a rule. `/api/changes?types=new-product` lists them.
- **Removed items:** when a full fetch no longer contains an item, it gets `removedAt` and disappears from
  the lists, but its page still works. A full fetch that returns fewer than half the known items is treated
  as a glitch, and nothing is removed.

## Adding a source

1. Save a few real responses to `docs/source-samples/` and document the source in `docs/sources.md`.
2. Implement `SourceAdapter` ([`api/src/adapters/types.ts`](api/src/adapters/types.ts)):
   - `id`: a `SourceId`. Add it to the union in `shared/src/types.ts` and to `SOURCES` in `shared/src/constants.ts`
     (label, home page, description and read method), and list the addresses it reads in
     [`catalog.ts`](api/src/adapters/catalog.ts). Both feed the Sources page.
   - `fetch(ctx)`: network only. Use `ctx.http` (custom User-Agent, retries, backoff, `Retry-After`) and
     `await ctx.http.pause(1000)` between requests. Honour `ctx.since` and set `incremental: true` if the
     source can filter by modified date. Return `full: true` only when the result is the complete set,
     because a full result can mark missing items as removed.
   - `map(raw, ctx)`: a pure function from the raw payload to `MappedItem[]`. Sanitise HTML with
     `sanitizeHtml`, and catch per-item errors so that one bad item doesn't fail the batch.
3. Register it in [`api/src/adapters/index.ts`](api/src/adapters/index.ts), and add its sample payload to
   [`api/src/dev/samples.ts`](api/src/dev/samples.ts) so the offline seed and e2e tests include it.
4. Add tests that map the saved samples and cover every status and date shape.
5. If the source needs access guidance, add rules to [`programs.json`](api/src/enrichment/programs.json).
