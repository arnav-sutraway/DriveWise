# DriveWise AI

DriveWise is a driving education app with a React/Vite frontend, a Django RAG backend, and an interactive Three.js town intersection. Questions are answered only from the driver's manuals in the knowledge base, with numbered citations; if nothing relevant is found, the coach says so instead of guessing.

## Requirements

- Node.js 20.19+ or 22.12+
- npm
- Python 3.10+

## Setup

The React/Vite project lives in `frontend/`. From the project directory, install its dependencies and run the Vite development server:

```bash
cd frontend
npm install
npm run dev
```

In a second terminal, start the Django API:

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
cp .env.example .env          # then paste your GEMINI_API_KEY into .env
python manage.py migrate
python manage.py ingest_documents --state Georgia --edition 2026   # PDFs, .txt, and .md in data/manuals/
python manage.py runserver
```

## RAG chatbot (backend)

1. Get a free Gemini API key at https://aistudio.google.com/apikey and put it in `backend/.env` (never commit `.env`).
2. Put local PDFs or UTF-8 `.txt`/`.md` files in `backend/data/manuals/`.
3. Run `python manage.py ingest_documents --state Georgia --edition 2026`. Re-running replaces the same files. If you change the embedding model outside the Developer Portal, re-ingest the dataset so its vectors use the new model.
4. To ingest a public web page, set its exact hostname in `KNOWLEDGE_ALLOWED_HOSTS` in `backend/.env` (for example `KNOWLEDGE_ALLOWED_HOSTS=dds.georgia.gov`), then run `python manage.py ingest_url https://dds.georgia.gov/... --state Georgia --edition 2026`. Only HTTPS pages from explicitly allowlisted hosts are fetched; redirects and non-public DNS addresses are rejected.

Besides the two driver's manuals, `backend/data/manuals/` holds Georgia traffic law and Atlanta scooter rules: Georgia Code Title 40 Chapter 6 (Uniform Rules of the Road) and the § 40-1-1 definitions as statute-only Markdown (Public.Resource.Org release of November 2022, so later amendments are missing), the Georgia DPS low-speed and small vehicles guide (July 2024), Atlanta's dockless scooter ordinance 18-O-1322, and the City of Atlanta's scooter rider rules. The DPS guide and the Atlanta "Move Smart" flyer are table/column layouts that extract poorly, so they are ingested as faithful Markdown transcriptions; their original PDFs are kept in `backend/data/manuals/sources/`, which `ingest_documents` skips because it does not read subfolders.

### Local testing without Gemini (Claude Code)

The free Gemini tier runs out quickly, so there is a local-testing profile that uses no Gemini quota or API key. Answers come from your own Claude Code login (`claude -p`, run with every tool, plugin, MCP server, and saved session disabled, so a question can only produce text), and passages are found with the offline `hashing` embedder in a separate `db.local.sqlite3`, so they never mix with Gemini embeddings. Requires the `claude` CLI on your PATH and signed in.

```powershell
cd backend
Copy-Item .env.local.example .env.local      # once
$env:DRIVEWISE_ENV_FILE = ".env.local"       # this terminal only
python manage.py migrate                     # once
python manage.py ingest_documents --state Georgia   # once, offline, ~15 s
python manage.py runserver
```

Open a new terminal (or run `Remove-Item Env:DRIVEWISE_ENV_FILE`) to go back to Gemini. Hashing retrieval matches keywords rather than meaning, so it misses synonyms (for example "helmet" vs. the law's "protective headgear"); use Gemini to judge answer quality. `CLAUDE_CODE_MODEL` (default `haiku` in the example file) picks the model.

The same parsers are available to future upload/API flows via `apps.knowledge.services.file_ingestion.parse_text_upload` / `ingest_text_upload` and `apps.knowledge.services.web_ingestion.fetch_web_page` / `ingest_web_url`. Both paths pass extracted text through shared Unicode, control-character, entity, and whitespace cleanup before chunking and embedding. Text uploads are UTF-8 `.txt` or `.md` files limited to 10 MiB. Web responses support HTML, plain text, and JSON and are limited to 5 MiB.

Pipeline (`backend/apps/`):

| Step | File |
| --- | --- |
| Read PDF, local text, or allowlisted web pages | `knowledge/services/document_ingestion.py`, `file_ingestion.py`, `web_ingestion.py` |
| Clean and split text into chunks | `knowledge/services/preprocessing.py` |
| Embed (`RAG_EMBEDDER=gemini`, or `hashing` offline) | `knowledge/services/embedding_generation.py` |
| Retrieve (cosine search, `RAG_TOP_K`, `RAG_MIN_SCORE`) | `knowledge/services/vector_retrieval.py` |
| Classify the question's intent (story 8) | `chat/services/intents.py`, `strategies.py` |
| Build the prompt for that intent | `chat/services/prompts.py` |
| Generate (Gemini `RAG_CHAT_MODEL`, or `RAG_LLM=claude_code` for local testing) | `chat/services/inference.py` |
| Check the answer cites a retrieved passage | `chat/services/response_validation.py` |
| Run the steps above | `chat/services/rag.py` |

`POST /api/v1/chat/` with `{"message": "..."}` returns an answer and a predefined visualization intent:

```json
{
  "answer": "The grounded answer, with manual citations [2].",
  "grounded": true,
  "sources": [
    {
      "number": 2,
      "title": "Final GA Drivers Manual artwork 2023 2024 revised June 2023",
      "page": 43,
      "url": "/api/v1/documents/13/file/#page=43",
      "official_url": null
    }
  ],
  "intent": "procedure",
  "intent_label": "Step-by-step",
  "visualization": { "scene": "parking", "scenario_id": "parallel" }
}
```

`sources` lists only the passages the answer cites (empty for ungrounded answers). `url` opens the exact copy the coach read: `GET /api/v1/documents/<id>/file/` serves the ingested file inline (only supported files inside `data/manuals/`), and `#page=N` opens PDFs at the cited page. `official_url` is the public original, taken from `backend/data/manuals/source_links.json` (file name → https URL; read per request, so editing it needs no re-ingest) or from the page URL for `ingest_url` documents. The chat shows each `[n]` as a link and lists the sources under the answer.

`visualization` is `null` for ungrounded answers or questions that do not clearly name a supported demonstration. The server maps only to predefined scene IDs; the model cannot supply animation instructions or arbitrary IDs. A grounded four-way-stop question opens the intersection demo, while a grounded question about parallel, perpendicular, reverse-in, or angle parking opens that parking lesson. Errors: 400 bad input, 503 missing API key, 502 provider failure.

## Dynamic prompts (story 8)

The system prompt is built for each question at runtime instead of being one fixed string. Each
question is matched to an intent, and that intent's strategy (instructions and word limit) is added
to the shared grounding rules:

| Intent | Example | Default answer style |
| --- | --- | --- |
| `practice` | "Quiz me on road signs" | Up to 3 quiz questions with cited answers, a scenario, or a memory aid |
| `procedure` | "How do I parallel park?" | Numbered steps, each cited |
| `explanation` | "Why do I yield at a roundabout?" | The rule plus the reason behind it, 1–2 short paragraphs |
| `factual` | "What is the speed limit in a school zone?" | Direct answer in 1–3 sentences, numbers quoted exactly |
| `general` | anything else | The original all-purpose prompt |

**Managing it in the Developer Portal.** Sign in at `/developer` with a staff account and open
**Prompt Strategies**. Developers can:

- **Add their own response types** (for example "Comparison"), with a name, description,
  instructions, trigger phrases, and word limit, and delete them later (up to 10).
- **Edit any type**: turn it on or off, and change its instructions, trigger phrases, and word
  limit. Built-in types keep their names and can be reset to their defaults.
- **Change the check order** with the up/down arrows. Types are checked top to bottom and the first
  matching trigger phrase wins; `general` is always the fallback. New types start at the top.
- **Test a question**: see which type it gets, which trigger phrase matched, and the exact system
  prompt, using unsaved edits and without calling the model.

Saved changes apply to the next chat message.

- Phrases match whole words, ignore case, and `*` stands for any words (`what does * mean`).
  Matching needs no extra model call, so it adds no latency or API quota.
- The grounding rules (passages only, `[n]` citations, `NO_ANSWER`, no invented numbers) are in
  every prompt, including custom types, and are shown but locked, because the citation check
  rejects answers without them.
- Built-in defaults live in `chat/services/strategies.py` (trigger phrases in
  `chat/services/intents.py`). Edits and custom types are stored in the `PromptStrategySetting`
  table and the check order in `SystemConfiguration.prompt_intent_order` (migration
  `knowledge.0005`). If they cannot be read, the defaults are used.
- **Reset built-in types and order** restores the five built-in types and the default order;
  custom types are kept and can be deleted individually.
- The chat response includes `intent` and `intent_label`, and the chat shows the label on grounded
  answers, including for custom types.
- API (staff only): `GET`/`POST /api/v1/developer/prompts/` (`{"strategies": [...], "order": [...]}`),
  `POST .../prompts/types/`, `DELETE .../prompts/types/<id>/`, `POST .../prompts/reset/`,
  `POST .../prompts/preview/`.

## Usage

- Choose a suggested question or enter a driving-rule question and select **Ask coach**. Answers come only from the manuals in the knowledge base.
- A grounded question about a supported driving scenario opens and plays its 3D demonstration. Questions without a grounded answer do not trigger a scene.
- Use **Play demo** to watch the vehicles approach, stop, highlight the scripted first-to-stop vehicle, and proceed through the intersection.
- Select **Parking Simulator** to practice parallel, forward/perpendicular, reverse-in, or angle parking. Use the play/pause, restart, and step controls; select a step or technique to reset the walkthrough.
- Drag either 3D scene to orbit the view and scroll/pinch to zoom.

`GET /api/v1/health/` checks the backend. `POST /api/v1/chat/` answers questions (see above). Parking guidance in the simulator cites the Georgia DDS 2024–2025 Parent/Teen Driving Guide, “Parking” (PDF pp. 21–22). In particular, the reverse-in example is identified as a practice variation: the guide's perpendicular-parking sequence describes a forward entry and does not prescribe that reverse-in maneuver. The on-screen guidance is educational and does not replace an instructor or the current Georgia Driver's Manual.

Future scenario controls should be selected from the predefined frontend scenario set rather than supplied as arbitrary IDs or animation instructions.

### 3D simulator assets and limits

The driving and parking scenes use Three.js with React Three Fiber. The vehicle model is **Car Concept** by Eric Chadwick of Darmstadt Graphics Group GmbH (2024), distributed through Khronos Group's glTF Sample Assets under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Its local license and attribution are in `frontend/public/models/car-concept/LICENSE.md`. DriveWise adapts the model's color and scale, removes the excluded Khronos logo texture, and hides the license-plate and steering-emblem meshes.

The lessons are deterministic, kinematic visual demonstrations: steering and wheel motion are derived from scripted paths. They do not use a vehicle physics or collision solver and are not a substitute for in-car instruction, a safe practice area, or an instructor's judgment.

### Browser simulation engine evaluation

Reviewed 2026-11-30 against the current React 19/Vite application and its four scripted parking exercises. The existing renderer is Three.js with React Three Fiber (R3F), which is specifically a React renderer for Three.js; the current R3F documentation pairs version 9 with React 19.

| Option | Relevant strengths | Main production trade-off | Fit for DriveWise |
| --- | --- | --- | --- |
| **Keep Three.js / R3F** | Reuses the current React routes, controls, scene code, and assets. R3F supports declarative React scenes and frame-loop updates. | Three.js does not provide the vehicle dynamics currently missing; a physics library would be a separate addition and would still need a vehicle model and tuning. | **Recommended now.** The current need was scene and vehicle quality, not an engine rewrite. |
| **Three.js / R3F + Rapier** | React-oriented Rapier binding; Rapier is WebAssembly-based and can add rigid-body collision and dynamics without replacing the renderer. | Adds asynchronous WASM loading and a physics layer; a general rigid-body solver alone does not make the car behave like a calibrated road vehicle. | Best incremental proof of concept if dynamic collisions or user-steered movement become product requirements. |
| **Babylon.js + Havok** | Babylon documents a modern physics-plugin architecture and a Havok integration. | Rebuild the current R3F scenes, camera/control wiring, and React integration around a different renderer and scene API. | Consider only if the product grows into a broader physics-heavy 3D application. |
| **PlayCanvas + Ammo.js** | Browser-focused engine; its physics documentation describes Ammo.js (Bullet via WebAssembly), and it provides a raycast vehicle-physics example. | Separate engine/runtime and authoring workflow to integrate with the existing React application. | A viable standalone simulator alternative, but not a low-risk incremental change here. |
| **Unity Web** | A full game-engine workflow with dedicated web builds, profiling, and mobile optimization guidance. | Adds a separate C# project and web build/distribution pipeline alongside the React application. | Appropriate if the team needs Unity-specific tooling/assets enough to justify a separate embedded runtime. |
| **Unreal Pixel Streaming** | Streams a remotely rendered Unreal application interactively to browser and mobile clients over WebRTC. | Requires a running GPU-capable application and streaming/network services; adds infrastructure, latency, and operating cost. | Not justified for these short, local browser demonstrations. |

**Recommendation:** retain Three.js/R3F, use the upgraded local glTF vehicle and improved scene materials/lighting, and keep the current deterministic paths for instructional walkthroughs. If learners must steer freely or receive collision feedback, prototype one parking mode with Rapier before considering a renderer migration. Evaluate initial load, mobile frame time, collision behavior, and the vehicle model separately; do not present generic rigid-body motion as validated driving physics.

On the current local build, the bundled vehicle model and decoder directory is 4.97 MiB, and Vite reports a 762 KiB minified Three.js chunk (205 KiB gzip) above its 750 KiB warning threshold. These are bundle measurements, not device performance results. Before production rollout, measure cold-cache load and frame time on representative mobile devices; route-level lazy loading and asset tuning are the next options if those measurements miss the product's performance budget.

References: [Three.js documentation](https://threejs.org/docs/), [R3F introduction and React compatibility](https://r3f.docs.pmnd.rs/getting-started/introduction), [React Three Rapier](https://github.com/pmndrs/react-three-rapier), [Rapier JavaScript setup](https://rapier.rs/docs/user_guides/javascript/getting_started_js), [Babylon.js physics overview](https://doc.babylonjs.com/features/featuresDeepDive/physics/) and [physics engine integration](https://doc.babylonjs.com/features/featuresDeepDive/physics/usingPhysicsEngine), [PlayCanvas physics](https://developer.playcanvas.com/user-manual/physics/) and [vehicle-physics example](https://developer.playcanvas.com/tutorials/vehicle-physics/), [Unity Web platform](https://docs.unity.com/en-us/engine/6000.6/manual/platform-specific/webgl) and [Web build distribution](https://docs.unity.com/en-us/engine/6000.6/manual/platform-specific/webgl/building-distribution), and [Unreal Pixel Streaming](https://dev.epicgames.com/documentation/en-us/unreal-engine/pixel-streaming-in-unreal-engine).

For local development, Django uses SQLite and a development-only secret key. Set `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=false`, and `DJANGO_ALLOWED_HOSTS` appropriately before any non-local deployment. Production deployments should collect and serve static files from `backend/staticfiles/` or configure a static-file host.

The `.azure/` directory contains project-planning and integration handoff documents from the original Azure planning workflow. Django and Vite do not read it at runtime, so it can be removed if those planning records are no longer useful.

## Performance monitoring (story 4)

Monitoring runs locally in Django. After installing the backend requirements:

```powershell
cd backend
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py createsuperuser
.\.venv\Scripts\python.exe manage.py runserver
```

Sign in at `http://127.0.0.1:8000/admin/`, then select **Open chatbot performance dashboard**,
or visit `/admin/performance/`. Only active staff accounts can access it. The dashboard
supports 15-minute and one-hour windows, refreshes every 30 seconds while visible,
and lets you pause automatic refresh.

It displays average, maximum, and estimated p95 latency, system failure rate, failure
categories, and timings for question embedding, passage retrieval, and answer generation.
The p95 value is the upper bound of the histogram bucket containing the 95th percentile,
not an exact percentile. Values above the largest bucket display `> 300 s`.

Latency covers completed backend chat requests, including provider retries, up to when
the response is ready and before storing metrics. It excludes browser/network time and
in-flight requests. Stage measurements include failed attempts; skipped stages are absent.
Failure rate is server failures divided by completed valid requests (successes + server
failures). Invalid input and wrong HTTP methods are excluded from that denominator and
latency summaries. A normal ungrounded/no-answer response counts as successful.

No targets are assumed. Set these optional values in `backend/.env`, then restart Django:

```dotenv
# Example targets only; use the targets agreed for your project. Zero disables a threshold.
PERFORMANCE_LATENCY_WARNING_MS=10000
PERFORMANCE_FAILURE_WARNING_PERCENT=5
```

Warnings flag a p95 bucket above the latency target or an error rate at/above its threshold.
Unset targets show baseline mode; missing samples show **No data**. Read failures show
**Metrics unavailable**. A metric-write failure emits a diagnostic warning without changing
the chat response; lost measurements are not retried/reconstructed. These metrics are not
an external uptime monitor and cannot observe requests lost when the process exits.

The performance dashboard persists only minute-level aggregates (stage, outcome, duration
bucket, sample count, total and maximum duration). Per-request usage logs are kept
separately; see below. Neither stores prompts, answers, or user identities.
Database-side counter increments support concurrent workers sharing the same database;
SQLite is intended for local development. Keep metric storage and cleanup in the hosting
plan when choosing a production database.

To remove aggregates older than seven days, run this locally as needed (schedule after hosting):

```powershell
.\.venv\Scripts\python.exe manage.py prune_performance_metrics --days 7
```

## Usage logs (story 12)

Sign in at `/admin/` as staff and select **View chatbot usage logs**, or visit `/admin/usage/`.
It uses the same staff-only access as the performance dashboard and shows the number of
queries, average response time, and the most recent requests (timestamp, response time,
outcome) for the last hour or 24 hours. Each valid chat request is recorded by the same
`monitor_chat` wrapper as the performance metrics. Question text, answers, and user
identities are not stored.

## Verification

```bash
cd frontend
npm test
npm run build
```

The backend tests can be run from `backend/`:

```bash
python -m pytest apps/knowledge/tests -q
python manage.py test
```

The frontend tests cover the Django API client and existing scripted 3D/right-of-way behavior.

## Project layout

```text
frontend/
  src/
    components/ Coach chat, learning workspace, and reusable 3D scene
    data/       Prepared driving scenarios and suggested questions
    logic/      Deterministic right-of-way and animation logic with tests
    services/   Django API client with tests
  index.html    Vite application document
  package.json  Frontend dependencies and scripts
  vite.config.js Development API proxy and build configuration
backend/
  config/       Django settings and project entry points
  apps/api/     Versioned health and chat routes
  apps/frontend/ Serves the built SPA from Django
  apps/chat/    RAG pipeline, prompt, LLM inference, answer validation
  apps/knowledge/ Documents/chunks, PDF/text/web ingestion, preprocessing, embeddings, retrieval
  data/manuals/ Manuals, Georgia/Atlanta traffic law (PDF and Markdown) for the knowledge base;
                sources/ keeps original PDFs of transcribed documents (not ingested)
```

## Developer Portal

Create an authorized staff account for local development:

```bash
cd backend
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

Open `http://127.0.0.1:8000/developer/` and sign in with that staff account. The
same account works at `http://localhost:5173/developer/` while `npm run dev` is running,
and at `http://127.0.0.1:8000/admin/`. With `DJANGO_DEBUG=true` (the default), Django
trusts the Vite dev server's origin, so sign-in through port 5173 needs no extra setup.
If it reports "Invalid server response", restart `runserver` after pulling. The
portal includes document management, file/text/URL ingestion, chunk previews,
response evaluations, and persisted RAG configuration. Django session
authentication and `is_staff` authorization protect every Developer API
endpoint; regular accounts receive HTTP 403 and unauthenticated requests receive
HTTP 401. Public registration is not enabled.

Knowledge sources can be edited in place: metadata-only edits preserve the
existing index, while source-text edits rebuild that document's chunks and
embeddings using the active chunk settings. New uploads, text, URL ingestion,
deletion, and reprocessing use the same persistent document/chunk tables the
chat retriever reads. URL ingestion requires the target HTTPS hostname in
`KNOWLEDGE_ALLOWED_HOSTS`.

The configuration page's chunk size and overlap apply to future ingestion and
reprocessing. Retrieval settings apply to chat immediately. Changing the
embedding model re-embeds the current chunk index before saving the setting;
this can use provider quota and take time for large datasets. Chat model changes
apply to subsequent responses.

Response evaluations compare each generated answer with its expected answer
using cosine similarity from the active embedding provider. Each result records
the similarity score and the configurable pass threshold, as well as required
concepts, expected sources, retrieval context, grounding, and visualization
checks. Run details show expected and generated answers and the reasons a case
failed. The local `hashing` provider is a keyword-overlap approximation; use the
configured production embedding provider for meaningful semantic evaluation.
Clear **Save evaluation results to history** to run cases without writing results
to the database. Results stay in the current view. If a save fails, the portal
shows the completed results and tells you the run could not be saved.
Evaluation runs are synchronous and call the configured chat and embedding
providers for each case. Large suites can exceed hosting request timeouts or
provider quotas; keep production suites modest or add a background job worker
before scaling them.

For the Vercel deployment, `/developer/` is rewritten to the SPA entry point and
the Developer API is proxied to the configured PythonAnywhere backend. Deploy
the backend changes and run `python manage.py migrate` there before using the
portal; create a staff account with `python manage.py createsuperuser`. Set
`DJANGO_CSRF_TRUSTED_ORIGINS=https://drive-wise-beryl.vercel.app` in the backend
environment (and retain secure cookies with `DJANGO_DEBUG=false`) to allow
session login through the Vercel origin.

The current Django settings use SQLite (`SQLITE_PATH` can select its file).
Keep that file on persistent host storage and back it up; SQLite is intended
for local development and is not suitable for horizontally scaled,
high-concurrency production workloads.
