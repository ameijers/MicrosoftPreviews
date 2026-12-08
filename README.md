# Microsoft Preview Radar

Preview Radar collects what Microsoft is previewing, rolling out, releasing and retiring (private and
public previews, rollouts, general availability and retirement dates) from public Microsoft sources. It
shows them quarter by quarter, side by side, on a timeline, grouped into topics and as a map of features
that read alike, with "how to get access" guidance and related documentation, samples and articles for
each feature. A small language model that runs inside the Functions app reads every feature, so the
radar can tell which features are about the same thing; no text is sent to an AI service.

- **Using the site:** see the [user manual](docs/MANUAL.md): the views (with screenshots), filters,
  when data is refreshed, and questions.
- **Running it yourself:** read on. This README is for developers and operators.

Live: <https://microsoftpreviewradar.promethean.academy> (also at
<https://purple-sky-0240b2b0f.3.azurestaticapps.net>)

![Preview Radar, Relations view: the features that read most like the selected one, with why each is linked](docs/images/relations.png)

## Contents

- [Quick start (local)](#quick-start-local)
- [Components](#components)
- [Architecture](#architecture)
- [The language model in the Functions app](#the-language-model-in-the-functions-app)
- [Refresh schedule](#refresh-schedule)
- [Other local setups](#other-local-setups)
- [Deploy to Azure](#deploy-to-azure)
- [Configuration](#configuration)
- [Commands](#commands)
- [Repository layout](#repository-layout)
- [HTTP API](#http-api)
- [Sources](#sources)
- [How the features work](#how-the-features-work)
- [Data model](#data-model)
- [Adding a source](#adding-a-source)
- [Licence](#licence)

## Quick start (local)

Prerequisites: **Node.js 22.12 or later** and npm 10 or later. Nothing else is needed: locally, the API
keeps its data in a JSON file instead of Cosmos DB, and no Azure account is used.

```bash
git clone https://github.com/ameijers/MicrosoftPreviews.git
cd MicrosoftPreviews
npm install

# 1. Download the language model (~23 MB, into api/models/, gitignored). It finds similar features,
#    topics and related content; see "The language model in the Functions app".
npm run fetch:model

# 2. Fill a local store with real data (.data/store.json). The first run takes several minutes:
#    Azure Updates is large, and every feature is embedded once.
npm run ingest

# 3. Start the API (http://localhost:7071/api) and the web app (http://localhost:5173)
npm run dev:api        # in one terminal
npm run dev:web        # in another
```

Open <http://localhost:5173>. Related content ("Learn more" links) is collected separately:
`npm run resources -- --minutes 10` fills some of it.

**Offline:** `npm run dev:seed -w @radar/api` serves the saved samples in `docs/source-samples/` and makes
no network calls. The e2e tests use it.

**Check everything** before you push: `npm run lint && npm run build && npm test && npm run test:e2e`.

More local setups (Functions Core Tools, the SWA CLI, the Cosmos DB emulator) are under
[Other local setups](#other-local-setups).

## Components

### Azure services

| Service                              | Plan                      | Used for                                                                           |
| ------------------------------------ | ------------------------- | ---------------------------------------------------------------------------------- |
| Azure Static Web Apps                | Standard                  | Hosts the web app; forwards `/api` to the Functions app (linked backend)           |
| Azure Functions                      | Flex Consumption, Node 22 | The HTTP API and the timers that read sources and collect related content          |
| Azure Cosmos DB for NoSQL            | Serverless                | Features, change events and per-source sync state                                  |
| Azure Blob Storage                   | Standard LRS              | Raw source snapshots, embeddings, the similarity graph and topics, related content |
| Azure Key Vault                      | Standard, RBAC            | Optional secrets only (GitHub token, Message Center client secret)                 |
| Application Insights + Log Analytics | Pay as you go             | Logs, traces and failures                                                          |

Everything is created by the Bicep templates in [`infra/`](infra/) through the Azure Developer CLI.

### Code

An npm workspaces monorepo in TypeScript (~6.0):

| Part                   | Main packages                                                                                                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `web/` (front end)     | React 19, Vite 8, three.js 0.187 (the experimental 3D map), DOMPurify 3 (sanitises source HTML), Inter and Space Grotesk fonts                                         |
| `api/` (Functions app) | @azure/functions 4, @azure/cosmos 4, @azure/storage-blob 12, @azure/identity 4 (managed identity)                                                                      |
| `api/` (reading)       | fast-xml-parser (RSS), node-html-parser, marked (Markdown), sanitize-html, html-entities                                                                               |
| `api/` (meaning)       | onnxruntime-web and @huggingface/tokenizers (runs the all-MiniLM-L6-v2 embedding model locally), umap-js (3D layout), Louvain community detection (topics, no library) |
| `shared/`              | The `PreviewItem` model, stages, families, fuzzy dates and filter helpers, used by both                                                                                |
| Tooling                | esbuild (bundles the Functions app), ESLint 10, Prettier 3, Vitest 5 (unit), Playwright 1.65 with axe-core (end-to-end and accessibility), tsx                         |
| Infrastructure         | Bicep, Azure Developer CLI (`azure.yaml`), GitHub Actions (`.github/workflows/`)                                                                                       |

No third-party AI service is called: the language model runs inside the Functions app (see
[The language model in the Functions app](#the-language-model-in-the-functions-app)). The optional
Azure OpenAI enrichment is off by default.

## Architecture

```
 Microsoft sources ─────► Azure Functions (Flex Consumption, Node 22)
 (REST, RSS, Learn)        • ingestTimer     every 6 h: read sources, merge, record changes,
                                             then update embeddings, the graph and topics
 Learn, DevBlogs, ────►    • resourcesTimer  hourly: related content for features that are due
 GitHub, Stack Overflow    • ingestNow       HTTP, run an ingestion by hand (function key)
                           • GET /api/items, /items/{id}, /products, /changes, /sources,
                             /graph, /topics, /items/{id}/related, /items/{id}/resources,
                             /resources, /health
                              │                                   │
                              ▼                                   ▼
                  Cosmos DB (serverless)                 Blob Storage
                  • items   (pk /productFamily)          • raw/        source snapshots (lifecycle-managed)
                  • changes (pk /productFamily, TTL 400 d)• relations/  vectors, graph, topics
                  • state   (pk /id)                     • resources/  resources.json.gz
                              ▲
                              │ linked backend (/api)
 Browser ──► Azure Static Web Apps (React + Vite, static files)
```

Static Web Apps' built-in functions can't run timer triggers, so the API is a separate Functions app,
linked to the Static Web App as its backend. Linked backends need the SWA **Standard** plan.

**Security:**

- The Functions app reaches Cosmos DB, Storage and Application Insights with its **managed identity**.
  Cosmos and Storage have key access disabled, and no app setting holds a key or connection string.
- Optional secrets live in Key Vault and are referenced from app settings, never stored in the repo.
- HTML from sources is sanitised twice: with sanitize-html when it's ingested, and with DOMPurify before
  it's shown.

## The language model in the Functions app

The radar needs to know which features are about the same thing: for **similar features**, the
**Relations** view, **topics**, the **3D map**, and to decide whether a documentation page or blog post
found by search is really about a feature. It does this with a small language model that runs inside
the Functions app, in the same process as the rest of the code.

### What kind of model it is

It is [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2), a
_sentence-embedding_ model from the sentence-transformers project, in the ONNX export published as
[`Xenova/all-MiniLM-L6-v2`](https://huggingface.co/Xenova/all-MiniLM-L6-v2):

| Property     | Value                                                                                          |
| ------------ | ---------------------------------------------------------------------------------------------- |
| Architecture | A 6-layer transformer (a distilled BERT, MiniLM), about 22 million parameters                  |
| Output       | 384 numbers per text (an _embedding_)                                                          |
| Input        | English text, up to 256 word pieces; longer text is cut                                        |
| File         | `onnx/model_quantized.onnx` (8-bit weights), plus `tokenizer.json` and `tokenizer_config.json` |
| Size         | About 23 MB in the deployment package                                                          |
| Licence      | Apache 2.0                                                                                     |

It is **not a generative model** like GPT. It doesn't write text, answer questions or summarise. It
reads a text and returns a list of 384 numbers that stands for its meaning: texts about the same thing
get similar numbers, even when they share few words. "Restore deleted Teams chats" and "Recover
messages removed from a Microsoft Teams conversation" score 75% alike; "Restore deleted Teams chats"
and "Immutable vaults for Azure Backup" score 11%. Comparing those numbers is all the radar does with
it.

Why this model and not a cloud service:

- **No cost per call, no keys, no quotas.** The work runs on the Functions app's own CPU.
- **No data leaves the app.** Feature text is never sent to an outside service.
- **Same input, same output.** The model is fixed, so a feature that doesn't change keeps its
  vector, and runs can be compared.
- **Small and fast enough:** embedding all ~15,000 features takes about 15 minutes on one CPU core;
  a normal 6-hourly run embeds only the few dozen that changed, in seconds.

### How it runs inside Azure Functions

[`api/src/relations/embedder.ts`](api/src/relations/embedder.ts) loads and runs the model:

- **Runtime:** [ONNX Runtime Web](https://onnxruntime.ai/) (`onnxruntime-web`), the WebAssembly build,
  with SIMD and one thread. The WebAssembly build has no native binaries, so the same package runs on
  Windows, macOS and the Linux workers of Flex Consumption, and nothing has to be compiled for Azure.
- **Tokenizer:** `@huggingface/tokenizers` (JavaScript), with the model's own WordPiece vocabulary.
- **Packaging:** `npm run fetch:model` downloads the three model files from Hugging Face into
  `api/models/` (gitignored). `npm run build` ([`api/scripts/bundle.mjs`](api/scripts/bundle.mjs))
  copies them, and the ONNX Runtime `.wasm` and `.mjs` files, next to the bundled code in
  `api/deploy/`, which is what `azd deploy` uploads. Nothing is downloaded at run time. `MODEL_DIR`
  points at another folder of model files.
- **When it's loaded:** only when a run has something to embed; a run where nothing changed doesn't
  load it at all. Loading takes well under a second and about 200 MB of memory (the Functions
  instances have 2,048 MB). A batch of 64 long texts takes about 1.5 seconds on one core.

**From a feature to a vector**, step by step:

1. **The text.** [`itemText`](api/src/relations/build.ts) joins the feature's title, its products and
   its summary (or its description with the HTML removed), and keeps the first 1,200 characters:
   "Passkeys in Microsoft Entra ID. Microsoft Entra ID. Users can sign in with …".
2. **Tokens.** The tokenizer lowercases it and splits it into word pieces from the model's 30,522-entry
   vocabulary ("passkeys" → `pass`, `##key`, `##s`), between a `[CLS]` and a `[SEP]` marker. More
   than 256 pieces are cut, keeping the final `[SEP]`.
3. **The model.** Texts go through in batches of 32. For each word piece, the transformer returns 384
   numbers that describe it in the context of the whole text.
4. **One vector per text.** The word-piece vectors are averaged (_mean pooling_, ignoring padding) and
   scaled to length 1. This is how the model was trained to be used.
5. **Similarity.** Two features' similarity is the _cosine similarity_ of their vectors: because both
   have length 1, it's their dot product. 1 means the same meaning; unrelated texts score below about
   0.3, some even below 0. The percentages in the app ("84% alike") are this number × 100. They're a measure of
   closeness, not a probability.

### What happens in each run

After each ingestion, [`runRelations`](api/src/relations/build.ts) brings everything up to date:

1. **Embed what changed.** Every feature's vector is stored with the `lastModified` it was made from.
   Features that are new, changed or made with another model are embedded again; features that are no
   longer listed are dropped. Work stops after `RELATIONS_TIME_BUDGET_MINUTES` (20) and carries on in
   the next run; progress is saved every ~2,000 features, so a timeout loses little.
2. **Store the vectors.** Each vector is stored as 384 signed bytes (each number × 127, rounded): 4 times
   smaller than floats, with no visible effect on similarity. `vectors.bin.gz` holds the bytes and
   `vectors.json.gz` the ids, versions and model name, in the `relations` blob container (locally
   `.data/relations/`). About 6 MB for 15,000 features.
3. **Find neighbours.** When anything changed, every feature is compared with every other one (exact,
   not approximate: about a minute for 15,000), and its 10 closest with at least 30% similarity are
   kept, as `graph.json.gz`. While features are still waiting to be embedded, the old graph stays up.
4. **Lay out the 3D map.** UMAP (`umap-js`) turns the 15 nearest neighbours of each feature into a 3D
   position. It's seeded, so the same data gives the same map.
5. **Build topics** from the graph (see [Relationships, topics and the 3D map](#relationships-topics-and-the-3d-map)).

The hourly related-content job uses the same model: it embeds each search hit's title and excerpt and
compares it with the feature's stored vector (see
[Related content](#related-content-documentation-samples-and-articles-per-feature)).

### What it's used for, and the cut-offs

| Where                                      | Similarity needed                                                    |
| ------------------------------------------ | -------------------------------------------------------------------- |
| Stored in the graph                        | ≥ 30%, the 10 closest per feature                                    |
| **Similar features** in the details panel  | ≥ 50%                                                                |
| **Relations**, inner ring and outer ring   | ≥ 60% (a line between two inner features at ≥ 70%)                   |
| **Topics**                                 | Links of ≥ 60%; a topic's members ≥ 62% like its centre on average   |
| **3D map** "similar" lines                 | ≥ 70%, up to 4 per feature (≥ 65% and up to 8 for the selected one)  |
| **Related content** kept                   | Docs, training and samples ≥ 60%; articles and Q&A ≥ 55%; code ≥ 45% |
| "Similar, earlier work" in related content | Neighbours ≥ 60% that have links, when a feature has fewer than 3    |

### Limits

- **English only.** The model was trained on English; the sources are English.
- **Short texts.** It reads the title, products and summary, up to 256 word pieces. Features that say
  little ("Feature update for X") are placed by the little they say, often by product name.
- **Meaning, not facts.** Two features about the same product area score high even when one replaces
  the other. The app says "alike", never "depends on" or "replaces".
- **Changing the model** means changing `MODEL_ID` and `DIMS` in
  [`embedder.ts`](api/src/relations/embedder.ts) and the files in
  [`fetch-model.mjs`](api/scripts/fetch-model.mjs). The stored vectors carry the model name, so the
  next run re-embeds everything by itself (about 15 minutes, spread over runs if needed). The cut-offs
  above were calibrated for this model and would need checking.

### The optional generative model (Azure OpenAI)

The only generative model the radar can use is Azure OpenAI, for "how to get access" suggestions, and
it's **off by default** (`FEATURE_AI_ENRICHMENT=false`). When it's on
([`api/src/enrichment/ai.ts`](api/src/enrichment/ai.ts)):

- **Which features:** only private and public previews whose access the
  [`programs.json`](api/src/enrichment/programs.json) rules couldn't place, only when they're new or
  changed, and at most `AI_MAX_ITEMS_PER_RUN` (25) per run.
- **What is sent:** the feature's title, products and description as plain text, to your own Azure
  OpenAI deployment (`AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_DEPLOYMENT`), through the chat completions
  API (version 2024-10-21) with temperature 0, at most 400 tokens back, and JSON output.
- **The instruction:** use only the text given, answer "unknown" when it doesn't say, and never invent
  links, menu paths, flag names or programs. The answer is a method, up to 4 steps and up to 3
  requirements.
- **What is kept:** the JSON is checked; anything unexpected, or an "unknown" answer, is dropped. What's
  kept shows as "AI suggestion; verify".
- **Access:** the Functions app's managed identity, with the **Cognitive Services OpenAI User** role on
  the Azure OpenAI resource. No key.

## Refresh schedule

| What                                   | When                                                              | Where                                           |
| -------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------- |
| Read every source                      | Every 6 hours at minute 7 (00:07, 06:07, 12:07, 18:07 UTC)        | `ingestTimer`, CRON `0 7 */6 * * *`             |
| Full read (finds removed features)     | Each source once every 7 days (`FULL_SYNC_DAYS`)                  | Part of the 6-hourly run                        |
| Embeddings, similar features, topics   | Right after each ingestion, for new and changed features          | Same run (20-minute budget, continues next run) |
| Related content                        | Hourly at minute 37, up to 15 minutes per run                     | `resourcesTimer`, CRON `0 37 * * * *`           |
| A feature's related content is renewed | When it's new or changed, or its links are 7 days old (3 if none) | First fill of all features takes about a day    |
| API responses                          | Cached 5 minutes (the graph and topics 10)                        | `Cache-Control` headers                         |
| The browser                            | Loads data once per page load                                     | Reload to see new data                          |

A source is never read more often than every 6 hours (`MIN_INTERVAL_HOURS`), less 10 minutes of slack so
that a source starting a few seconds earlier than last time still runs at the next 6-hourly run. A run
started by hand is forced: it reads every source, however recently it was read (see below).

## Other local setups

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

## Deploy to Azure

Prerequisites: the [Azure Developer CLI](https://aka.ms/azd) (`azd`), Node.js 22.12 or later, and a
subscription where you can create resource groups and role assignments (Owner, or Contributor plus User
Access Administrator).

```bash
azd auth login
azd env new radar-dev                    # environment name → resource group rg-radar-dev
azd env set AZURE_LOCATION eastus2       # a region with Functions Flex Consumption
azd up                                   # provision (Bicep), build, and deploy the API and the web app
```

`azd up` prints the site's address at the end. Later code changes only need `azd deploy`; infrastructure
changes need `azd provision` (or `azd up` again).

**Choosing a region:** it needs Functions Flex Consumption and Static Web Apps. Some subscriptions (for
example sponsorship and trial ones) are refused new Cosmos DB or Functions capacity in busy regions such as
West Europe; if provisioning fails with a capacity or "not available" error, delete the resource group and
try another region. East US 2 works.

**Fill it the first time.** The timer fills the database within 6 hours. To fill it now, run the
`ingestTimer` function by hand: in the portal, open the Functions app → Functions → **ingestTimer** →
**Test/Run** → **Run**. A run started by hand is forced (every source is read now). Or call the Functions
admin API with the app's master key (Functions app → **App keys** → `_master`):

```bash
curl -X POST "https://<functions-app>.azurewebsites.net/admin/functions/ingestTimer"   -H "x-functions-key: <master key>" -H "Content-Type: application/json" -d '{"input":""}'
```

It answers `202 Accepted` and runs in the background; the Sources page shows the new counts when it's done.
The HTTP route `/api/admin/ingest` can't be reached on Azure: linking the Functions app to the Static Web
App puts the Static Web App's sign-in check in front of the Functions app's own URL, and the Static Web
App doesn't pass function keys on. Use that route with the local dev server.

The first run reads every source in full and embeds every feature, so the graph and topics may take a second run
(6 hours later, or run `ingestNow` again) to be complete. Related content fills itself over about a day.

**Prod** uses the same template with `azd env set RADAR_ENVIRONMENT_TYPE prod`: longer log retention,
continuous Cosmos backup, Key Vault purge protection and more scale. Without azd, use
`az deployment sub create -l eastus2 -f infra/main.bicep -p infra/env/dev.bicepparam`, then deploy the
`api/deploy` folder and `web/dist` yourself.

**What gets created** (resource group `rg-<env>`):

- Static Web App (Standard)
- Functions app (Flex Consumption) with a system-assigned managed identity
- Cosmos DB (serverless, keys disabled) with the `radar` database
- Storage account (shared keys disabled): the Functions deployment package and the `raw`, `relations`
  and `resources` containers
- Key Vault (RBAC)
- Log Analytics and Application Insights (local auth disabled)
- Role assignments for the managed identity on Cosmos DB, Storage and Key Vault

**Rough monthly cost for dev:** about $9 for the SWA Standard plan, plus small usage charges for Functions,
Cosmos serverless, Storage and Log Analytics.

### CI/CD (GitHub Actions)

- **`ci.yml`** runs on every push and pull request: lint, build, unit tests, the Playwright e2e and axe
  tests, and Bicep build and lint.
- **`deploy.yml`** runs `azd provision` and `azd deploy` on pushes to `main` (dev), or by hand for `prod`.
  It logs in to Azure with OpenID Connect, so GitHub stores no secret.

`deploy.yml` fails until this one-time setup is done:

1. Run `azd pipeline config`. It creates the federated credential and sets the `AZURE_*` variables in the
   GitHub repository.
2. Create GitHub environments `dev` and `prod`.
3. Add required reviewers to `prod`.

Until then, deploy from your own machine with `azd deploy`.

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
| `FEATURE_RELATIONS`                                | `true`      | Embeddings, related items, the graph and topics after each ingestion     |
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

## Commands

```bash
npm run lint
npm run build            # typecheck shared+api, bundle the Functions app (api/deploy), build web (web/dist)
npm test                 # Vitest: shared, api (adapters run against docs/source-samples), web
npm run test:e2e         # Playwright: smoke flow + axe accessibility (light and dark), offline
npm run ingest -- [--force] [--full] [source…]   # also updates embeddings, the graph and topics
npm run relations -- [--force]  # embeddings, graph and topics only, for the current store
npm run resources -- [--limit N] [--minutes M] [--id <itemId>]  # "Learn more" links for what is due
npm run fetch:model             # download the embedding model into api/models (build does this too)
npm run fetch:sample -- <source> [--since YYYY-MM-DD] [--show N] [--out file.json]
```

## Repository layout

| Folder                         | Contents                                                                                      |
| ------------------------------ | --------------------------------------------------------------------------------------------- |
| `shared/`                      | `PreviewItem` model, stage/family constants, `FuzzyDate`, timeline span and filter helpers    |
| `api/src/adapters/`            | One `SourceAdapter` per source                                                                |
| `api/src/ingest/`              | Ingestion run, merge, history and change detection                                            |
| `api/src/storage/`             | `ItemStore`: `MemoryStore` (local, optional JSON file) and `CosmosStore`; Blob snapshot store |
| `api/src/enrichment/`          | `programs.json` "how to access" rules; optional Azure OpenAI pass                             |
| `api/src/relations/`           | Local embeddings, nearest neighbours, the 3D layout and topics                                |
| `api/src/resources/`           | "Learn more" link search, scoring and storage                                                 |
| `api/src/http-api/`            | The HTTP API, independent of Azure Functions                                                  |
| `api/src/functions/`           | Azure Functions entry point (HTTP and timer triggers)                                         |
| `api/src/dev/`, `api/src/cli/` | Local API server (no Core Tools needed), `ingest` and `fetch:sample` CLIs                     |
| `web/`                         | React front end                                                                               |
| `e2e/`                         | Playwright smoke and accessibility tests                                                      |
| `design/`                      | Claude Design hand-off: rules, tokens, mockups and screenshots                                |
| `infra/`                       | Bicep (`main.bicep`, modules, `env/dev.bicepparam`, `env/prod.bicepparam`)                    |
| `docs/`                        | [`sources.md`](docs/sources.md) and real responses in `source-samples/`                       |

## HTTP API

The Functions app serves a read-only JSON API under `/api` (through the Static Web App, so
`https://<site>/api/...`). Responses over 1 KB are gzip-compressed when the browser accepts it, and
cached as listed. Errors return `{ "error": "…" }` with status 400 (bad parameter) or 404.

| Endpoint                        | Returns                                                                                           | Cache  |
| ------------------------------- | ------------------------------------------------------------------------------------------------- | ------ |
| `GET /api/items`                | `{ total, truncated, items }`: feature summaries that match, sorted by next milestone             | 5 min  |
| `GET /api/items/{id}`           | One feature in full: description (sanitised HTML), history, how to get access                     | 5 min  |
| `GET /api/items/{id}/related`   | Its similar features (≥ 50%), best first, with the score                                          | 5 min  |
| `GET /api/items/{id}/resources` | Its related content, and "similar, earlier work" when it has little                               | 5 min  |
| `GET /api/resources`            | A compact index of every feature's related links (kind, site, Microsoft or not)                   | 5 min  |
| `GET /api/graph`                | The similarity graph: ids, 3D positions, the 10 nearest neighbours with scores (404 if none)      | 10 min |
| `GET /api/topics`               | `{ available, generatedAt, topics }`, without features no longer listed                           | 10 min |
| `GET /api/products`             | Product names per family                                                                          | 5 min  |
| `GET /api/changes`              | Change events (stage, dates, new products…)                                                       | 5 min  |
| `GET /api/sources`              | Every source with its status and counts                                                           | 5 min  |
| `GET /api/health`               | `{ ok, storage, version }`                                                                        | none   |
| `POST /api/admin/ingest`        | Runs an ingestion now; needs the function key (`code=`). Not reachable through the Static Web App | none   |

**`/api/items` parameters** (all optional; lists are comma-separated):

- `families`, `products` (`Family::Product`), `stages`, `sources`, `kinds` (`roadmap`,
  `announcement`), `clouds`: filters; an unknown value gives 400.
- `q`: words that must all appear in the title, family, products or tags (up to 200 characters).
- `from`, `to` (`YYYY-MM-DD`): only features with a date in that range; `undated=false` leaves out
  features without dates.
- `limit`: default 5,000, at most 20,000.

**`/api/changes` parameters:** `days` (1–90, default 7) or `since` (an ISO date), `types`
(for example `new-product`), `limit` (default 100, at most 500).

**`/api/admin/ingest` parameters** (local dev server and Functions host; on Azure, run `ingestTimer` by
hand instead): `force=true` ignores the 6-hour minimum gap for this run; `full=true` reads every source
in full (which also finds removed features).

The HTTP layer ([`api/src/http-api/service.ts`](api/src/http-api/service.ts)) doesn't depend on Azure
Functions; the local dev server ([`api/src/dev/server.ts`](api/src/dev/server.ts)) serves the same
endpoints.

## Sources

| Source                     | Id                | What becomes an item                                                                                                                                                                                                                                                            |
| -------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Microsoft Copilot Roadmap  | `m365`            | Every roadmap item (M365, Dynamics 365, Power Platform, Security…)                                                                                                                                                                                                              |
| Azure Updates              | `azure`           | Every update                                                                                                                                                                                                                                                                    |
| Fabric roadmap             | `fabric`          | Every feature (preview and GA rows merged)                                                                                                                                                                                                                                      |
| Microsoft Learn What's new | `learn`           | Entra, Intune (+ in development), Defender XDR, Purview, Sentinel, Copilot Studio, Fabric; Microsoft 365 Copilot release notes (those without a roadmap ID); Windows deprecated features; Windows message center (not the routine update posts); Azure DevOps features timeline |
| Edge Beta release notes    | `edge`            | Feature updates and announcements                                                                                                                                                                                                                                               |
| Windows Insider blog       | `windows-insider` | Feature posts (not the weekly build posts)                                                                                                                                                                                                                                      |
| GitHub changelog           | `github`          | Every post                                                                                                                                                                                                                                                                      |
| Microsoft Lifecycle        | `lifecycle`       | Each product on this year's and next year's "Ending support" pages, with its date                                                                                                                                                                                               |
| Microsoft Graph changelog  | `graph`           | Each API change entry of the last 12 months (beta = preview, v1.0 = GA)                                                                                                                                                                                                         |
| Message Center (optional)  | `message-center`  | Your tenant's posts, via Microsoft Graph; off by default                                                                                                                                                                                                                        |

[`docs/sources.md`](docs/sources.md) covers each source in detail: URLs, formats, quirks, stage and date
mapping, and where the implementation differs from the spec.

In the app, the **Sources** page (`/sources`, linked in the header and footer) lists every source. For
each one it shows what it covers, how it's read, the addresses fetched, how many items it contributes,
when it was last updated and whether the last run failed. It also lists sources that are available but
switched off, and links to the table filtered to each source. The data comes from `GET /api/sources`,
which returns `{ intervalHours, fullSyncDays, sources: SourceInfo[] }` and never includes the internal
fetch markers.

## How the features work

The look and layout follow the Claude Design hand-off in [`design/`](design/): `DESIGN.md` (rules),
`tokens.css` (colours, type, spacing; imported as is), `screens/*.dc.html` (mockups) and
`REDESIGN-ISSUES.md` (the order of the work). Every status has a shape as well as a colour.

**Product areas** (`shared/src/areas.ts`): keyword rules that split a few large products (Teams,
Copilot, Outlook, Purview, Entra, Intune) into areas, because no source tags anything finer than the
product. The API adds `areas` ("Microsoft Teams::calling") to each item summary from the title and
summary; the summary itself isn't sent. In the filters an area is a third level of the family group
(`fam=Microsoft 365::Microsoft Teams::calling`). To add a product, add its rules and a test in
`shared/test/areas.test.ts`.

**Tour** (`web/src/components/Tour.tsx`): six steps, opened once per browser on the first visit
(`radar.tour.done`) and from the **?** button. It doesn't open by itself in automated browsers
(`navigator.webdriver`), so the end-to-end tests aren't blocked by it.

**Simple view** (`/simple`: `web/src/simple.ts`, `web/src/components/SimpleView.tsx` and
`ModeSwitch.tsx`) is for people who find the full view too much. It uses the same filtered items and URL
state as the full view, so the **Simple / Full** switch keeps the filters. `simpleSections()` turns each
feature's milestones into three lists:

- new in the last 30 days, with a day or month date;
- coming in the next 3 months;
- retiring in the next 12 months.

Each feature appears once per list, with a plain sentence from `sentenceOf()`. "My products" sets `fam`
include filters. Export and print use `simpleReport()`. The simple page saves only its filters, and
`restoreView()` drops a stored `/simple` path, so the site always opens in the full view.

**Light mode.** The design is dark; light mode overrides the tokens under `:root[data-theme='light']` at
the end of `web/src/ui.css`, plus the few rules that used fixed colours. `web/src/theme.ts` sets
`data-theme` before the first render: the stored choice (`radar.theme`), otherwise the device's
`prefers-color-scheme`. The 3D map keeps its dark colours in both modes. The axe tests run every page in
both themes.

### Layout, filters and views

**Layout:** a top bar (views, search with the `/` shortcut, source sync status, Save view, Export, light/dark, the tour),
a filter rail on the left, the view, and a detail panel for the selected feature. The three never wrap:
each side panel folds to a strip at its edge (`SidePanel.tsx`; the choice is kept in this browser as
`radar.panels.open`). Below 1,100 px both start folded and open as a drawer over the view (Escape or a
click beside it closes it), and selecting a feature opens the details drawer.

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

| Path                | View                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                 | **Quarter:** every milestone (preview, rollout, GA, retirement) in one quarter, in lanes by family or by status, with a column per month and a line for today. A milestone dated only to the quarter, half or year goes in a "Sometime in" row above the months; a busy month shows its first milestones and "+N more". Comfortable or Compact text. Future milestones are dashed (planned). Bubbles explain buttons, views and status shapes on hover and keyboard focus.        |
| `/timeline`         | **Timeline:** 2024 to 2028, one row per feature grouped by family (groups fold), a bar segment per stage, a tick for retirement and a line for today. It opens on today. A zoom slider shows 5 years down to 6 months (`zoom=` months; Ctrl + wheel zooms around the pointer); an overview of milestones per quarter scrolls the track. Each family first shows 10 features, those with several stages and closest to today.                                                      |
| `/topics`           | **Topics:** features grouped by subject across products and families, named after the products and words they share. Cards show size, families, a status bar, milestones in the 90 days either side of today and a sparkline per quarter; sort by most active, largest or A–Z (kept in this browser), search, and "only topics across families". A topic's page (`topic=`) shows what its features share, counts and their timeline.                                              |
| `/relations`        | **Relations:** the neighbourhood of the selected feature in 2D. Up to 8 features at least 60% alike sit around it (closer and thicker when more alike), and up to 12 of their own matches on an outer ring; hover says what two features share, clicking moves a feature to the middle, and a path records where you have been. Find a feature, or start from one with a milestone coming up.                                                                                     |
| `/relations?map=3d` | **3D map (experimental):** families orbit the centre, features cluster around their family by meaning, and the selected feature's related content sits beside it. Drag to orbit, scroll to zoom, click to fly, or pick a family and a feature from the Go to dropdowns; a path, a neighbourhood depth (1 hop, 2 hops, everything), Fly to search, camera buttons. Layout settings, kept in this browser: features drawn (150, 400, 1,000 or all), spacing (1–3×) and auto-rotate. |
| `/compare`          | **Compare quarters:** two quarters side by side (`qa=`, `qb=`; by default the same quarter last year against this one). Tiles per milestone type with the change, the features that moved forward in both, both quarters' milestones by type (each links to the Quarter view) and a chart per family.                                                                                                                                                                             |
| `/watchlist`        | **Watchlist and alerts:** watched features with their next milestone and a warning when an announced date moved; what changed (status, dates, new content) with unread state; alert rules and delivery choices. Kept in this browser: alerts are not sent yet (see below).                                                                                                                                                                                                        |
| `/sources`          | Every source, its status, and a link to its items                                                                                                                                                                                                                                                                                                                                                                                                                                 |

The details panel, in the Quarter, Timeline, Topics and Relations views, lists **similar features** (with how alike they are and what they share) and links to the feature's topic.

The filter rail and the details panel can be resized by dragging their inner edge (or with the arrow keys on it; Home resets); the widths are kept in this browser.

**URL parameters:** `st`, `fam` and `rel` (repeated, one per value; a leading `-` means excluded, e.g.
`fam=-Azure`), `ms=1`, `hide` (a hidden site), `src` (a source id), `q`, `quarter=2026-Q4`,
`lanes=status`, `zoom=12` (timeline months on screen), `qa` and `qb` (the compared quarters), `item` (the selected feature), `topic` (an open topic) and `map=3d` (the 3D map). Links from before the redesign (`?sel=…&stages=…&view=…`,
`/item/{id}`) are converted. The home page reopens the last view you used.

The milestone rules are in [`web/src/quarter.ts`](web/src/quarter.ts), the filters in
[`web/src/facets.ts`](web/src/facets.ts) and [`web/src/state.ts`](web/src/state.ts).

### Relationships, topics and the 3D map

**Similar features** come from the nearest-neighbour graph described below: the details panel lists a
feature's neighbours, and says why each is linked (the same product, or title words both use, from
[`shared/src/words.ts`](shared/src/words.ts)). **Relations**
([`web/src/neighbourhood.ts`](web/src/neighbourhood.ts)) lays one feature's neighbourhood out in 2D:
neighbours at ≥ 60% on an inner ring (distance by similarity), two of each one's own neighbours on an
outer ring, and a line between inner neighbours that are ≥ 70% alike. Names wrap onto two lines; on
the rings a "Product:" prefix that only repeats the item's product or family is dropped (`shortName`),
and outer-ring names that would overlap a name already placed are hidden (the tooltip and the
screen-reader label keep the full title).

**Topics** ([`api/src/relations/topics.ts`](api/src/relations/topics.ts)) are built from the same graph
after it changes:

1. Features dated 2024–2028 become nodes; each nearest-neighbour link of ≥ 60% becomes an edge, weighted
   so that close links count much more than borderline ones.
2. Louvain community detection finds tightly linked groups. Groups of more than 60 are split again at a
   higher resolution; groups of fewer than 4, or whose members are on average less than 62% like their
   centre, are dropped. Features that fit no group stay out of topics.
3. Each topic is named after its dominant product and the title terms (words and word pairs) that are
   most frequent in it and rare elsewhere (tf-idf).
4. A topic keeps its id across runs while its members overlap the previous topic's by at least 40%, so
   links to it survive small changes.

The result (`topics.json.gz`, in the `relations` container) is served by `GET /api/topics`, without
features that are no longer listed. On the live data: about 540 topics covering about 6,700 of 7,700
features, 79 of them spanning more than one family, built in under a second.

The **3D map (experimental)** ([`web/src/relations.ts`](web/src/relations.ts)) draws families on an orbit, each
feature beside its family (placed within it by meaning, from the embedding map), and the selected
feature's related content beside the feature. Lines mean:

| Line      | Meaning                                                                                       |
| --------- | --------------------------------------------------------------------------------------------- |
| Part of   | Feature → its family                                                                          |
| Similar   | The two descriptions read alike (≥ 70%, up to 4 per feature; ≥ 65% and up to 8 for the focus) |
| Documents | Related content → the feature it is about                                                     |

The design's "works with" and "replaces" links have no source in the data, so "similar" takes their
place. When more features pass the filters than **Features drawn** allows (400 by default), those with
related content come first, then those with a milestone closest to today; the selected feature and its neighbours are always drawn. The side
panel lists every connection, so the map is usable by keyboard and screen reader too.

The vectors, the neighbours and the 3D positions are computed in the Functions app after every
ingestion: see [The language model in the Functions app](#the-language-model-in-the-functions-app).
The graph is served by `GET /api/graph` and a feature's neighbours by `GET /api/items/{id}/related`.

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

### Related content: documentation, samples and articles per feature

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
  - Every hit is embedded with the [same local model](#the-language-model-in-the-functions-app) and compared with the feature's own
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

## Licence

Copyright (c) 2026 Alexander Meijers. All rights reserved.

This repository is public so that it can be read, **not** so that it can be reused. No licence is
granted: you may not copy, use, run, deploy, modify, distribute or build on this code, in whole or in
part, without written permission. See [LICENSE](LICENSE) for the full terms and for the third-party
material (Microsoft sample data, the embedding model and npm packages) that keeps its own licence.
