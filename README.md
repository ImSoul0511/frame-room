# FrameRoom

FrameRoom connects clients with photographers and studios through portfolios and one workflow: discover -> agree on a Shoot Brief -> book -> collaborate -> select photos -> receive delivery -> review.

This is an internal educational project for Introduction to Software Engineering at VNU-HCM University of Science. The MVP implements a bilingual, AI-assisted photography workflow. See the [implementation contract](docs/api/mvp.md) and [verification record](plans/tasks/MVP-001-verification.md) for tested behavior and remaining real-AI evaluation requirements.

## Start here

**Agents: Read `agents/README.md` before working.** Supply this instruction explicitly to your assistant; there is intentionally no root AGENTS.md.

- [Product brief](docs/product/brief.md)
- [Architecture](docs/architecture/overview.md)
- [Contribution rules](docs/contributing.md)
- [Backlog](plans/backlog.md)
- [Refinement audit, implementation and verification](plans/tasks/FRAME-REFINEMENT.md)
- [Account registration and onboarding](docs/features/auth/packet.md)
- [Skill/artifact milestone](plans/tasks/AGENT-001.md)
- [Foundation task](plans/tasks/SETUP-001.md) and [verification](plans/tasks/SETUP-001-verification.md)
- [API contract](docs/api/mvp.md), [database relationships](docs/database/erd.md), and [versioned migrations](supabase/migrations)
- [Database setup and verification](docs/infrastructure/supabase-cloud-preview.md)
- [Deploy from GitHub](#deployment)

Documentation outside `report/` should be English. Reports retain their existing language. The product supports English (default) and Vietnamese, with a persistent language selector and complete translation dictionaries.

## Stack and boundaries

| Layer     | Choice                                                                                    |
| --------- | ----------------------------------------------------------------------------------------- |
| Web       | React 19, TypeScript, Vite SPA, Astryx, React Router, TanStack Query                      |
| API       | Node.js 22, TypeScript, Fastify, Zod                                                      |
| Shared    | Compiled ESM package, Zod schemas and inferred types                                      |
| Database  | Local Supabase PostgreSQL, Auth, Storage, Realtime; SQL migrations and RLS                |
| Workspace | pnpm 9.15.0                                                                               |
| AI        | AI SDK 7, AI Gateway, hosted Gemini models, pgvector(768), pgmq, TypeScript worker, Sharp |
| Deferred  | Tauri, payments, RAW workflows, custom training                                           |

Business routes cover accounts, discovery, portfolios, projects, studios/resources, booking, briefs, rooms, proofing, delivery, reviews, moderation and confirmed AI actions. Ordered migrations implement schema, RLS, Storage, Realtime and queues. The optional Python scaffold remains unused.

## Install and run

Use Node.js 22 (minimum 22.13), npm, pnpm 9.15.0 and Git. The application can run
against Supabase Cloud with Auth, Storage, Realtime and a server-only PostgreSQL
connection from the same project. See the [Cloud workflow](docs/infrastructure/supabase-cloud-preview.md).

From the root:

```sh
npm install --global pnpm@9.15.0
pnpm --version
pnpm install --frozen-lockfile
pnpm dev
```

Confirm that `pnpm --version` reports `9.15.0`. Use pnpm for workspace dependencies, which use the `workspace:*` protocol. See the [pnpm setup guide](docs/infrastructure/pnpm-without-corepack.md).

The repository also retains an optional local Supabase workflow. To use it,
start Docker Desktop's Linux engine and run:

```sh
pnpm db:start
pnpm demo:configure
pnpm demo:seed
pnpm dev
```

In another terminal, run `pnpm dev:worker` for queued AI work and temporary
reference cleanup. `demo:configure` captures local settings into ignored `.env`
without printing credentials. Seeding creates synthetic accounts and downloads 12
licensed Unsplash source images plus studio copies; it makes no paid AI calls.

Local demo accounts: `client@frameroom.test`, `photographer@frameroom.test`,
`manager@frameroom.test`, `food@frameroom.test`, and `admin@frameroom.test`.
Their synthetic local-only password is `FrameRoom-Demo-2026!`. Do not reuse these
accounts or credentials in a hosted environment. Photo references are not work by
the fictional providers; sources and license notes are recorded per image.

English is the default even in a Vietnamese browser. Select English or Vietnamese
in the header or Account settings; the preference persists on this browser. Forms
retain their input when switching. Dates, VND formatting, Astryx control text and AI
output follow the selected language. Existing user-authored content is preserved.

The dev command builds shared, then runs its compiler watcher, the API watcher, and Vite in the current terminal. Shared changes rebuild and restart the API; Vite updates the web. Stop with Ctrl+C. It never installs Python, starts Docker, or resets a database.

| Service                       | Address                      |
| ----------------------------- | ---------------------------- |
| Web                           | http://localhost:5173        |
| API health                    | http://localhost:4000/health |
| Supabase API, when started    | http://127.0.0.1:54321       |
| Supabase Studio, when started | http://127.0.0.1:54323       |

The `/health` web page reports API liveness with retry. It does not prove database
readiness. Windows users may use `scripts\start-dev.bat` for the development command.

## Environment

For the connected Cloud discovery and account preview, see the
[Supabase Cloud preview guide](docs/infrastructure/supabase-cloud-preview.md).

Web/API startup and health work without an environment file. Business features
require the project settings in `.env.example`.

| Variable                 | Default / purpose                                               |
| ------------------------ | --------------------------------------------------------------- |
| HOST                     | API bind address: 127.0.0.1                                     |
| PORT                     | 4000; integer 1-65535                                           |
| WEB_ORIGIN               | Exact origin http://localhost:5173, without path/trailing slash |
| LOG_LEVEL                | info                                                            |
| VITE_API_URL             | http://localhost:4000                                           |
| VITE_SUPABASE_*          | Browser Auth connection and public anonymous key                |
| DATABASE_URL, SUPABASE_* | Server DB/Auth/Storage connections; never browser-visible       |
| AI_GATEWAY_API_KEY       | Optional server-only key; absent means real AI is unavailable   |
| AI_TEXT_MODEL            | google/gemini-3.8-flash                                         |
| AI_IMAGE_MODEL           | google/gemini-3.1-flash-image                                   |
| AI_MONTHLY_BUDGET_USD    | 30 maximum, shared API/worker spend reservation limit           |

Process variables override the API's root .env. Vite loads root environment files with its normal mode precedence; restart it after changes. Only VITE_ variables are browser-visible: never use that prefix for secrets or service-role credentials. Match API URL/port and browser URL/WEB_ORIGIN. Vite uses a strict port rather than silently changing origins.

## Deployment

Both Render services deploy from `main` in `ImSoul0511/frame-room`. The [Blueprint](render.yaml) builds from the repository root.

| Existing Render service | Type                           | Public URL                                  |
| ----------------------- | ------------------------------ | ------------------------------------------- |
| `frame-room`            | Node API and background worker | https://frame-room-lf2g.onrender.com/health |
| `frame-room-1`          | Static site                    | https://frame-room-1.onrender.com           |

### Connect the existing services

Select `main` as the Blueprint source branch, use `render.yaml` and enable auto-sync. If a Blueprint already manages the API, update that Blueprint. [Adopt the existing resources](https://render.com/docs/infrastructure-as-code#adding-an-existing-resource) when Render asks how to handle name conflicts. Review the service names, types and IDs before applying. If Render proposes creating either service, cancel and check the Dashboard names against the YAML. A replacement site can receive a different URL.

Keep the existing Supabase variables on each service. The static build needs only the public `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in addition to the API URL set in the Blueprint. Keep database and service-role credentials on the API. Verify variables marked `sync: false` in each service's Environment settings.

Set the [Supabase Auth Site URL](https://supabase.com/docs/guides/auth/redirect-urls) to `https://frame-room-1.onrender.com` and allow `/auth/callback` and `/reset-password` on that origin. The static site rewrites client routes to `/index.html` so direct links keep their original paths.

After deployment, compare both service commit IDs with `origin/main`, check the API health endpoint and reload `/explore` and `/reset-password` on the frontend.

## Commands

All workspace commands use the pnpm CLI installed with npm.

| Command                                   | Purpose                                                           |
| ----------------------------------------- | ----------------------------------------------------------------- |
| pnpm dev                                  | Shared watcher + API + web                                        |
| pnpm dev:web / pnpm dev:api               | Build shared then start one app; use full dev for shared watching |
| pnpm build                                | Compile shared/API and build static web                           |
| pnpm --filter api start                   | Run built API with Node; build first                              |
| pnpm typecheck                            | Build shared and check workspace TypeScript                       |
| pnpm docs:check                           | Validate local documentation links and scan for untranslated text |
| pnpm lint                                 | ESLint; warnings fail                                             |
| pnpm format:check / pnpm format           | Check / apply formatting                                          |
| pnpm test                                 | Build shared and run Vitest                                       |
| pnpm check                                | Format -> docs -> lint -> typecheck -> tests -> build             |
| pnpm db:start / pnpm db:stop              | Start / stop local Supabase                                       |
| pnpm db:status                            | Local endpoints/credentials; do not publish output                |
| pnpm db:reset                             | Reset only local data; destructive                                |
| pnpm db:types                             | Generate DB types without overwriting them on command failure     |
| pnpm --filter web astryx component Button | Inspect installed Astryx APIs                                     |

The disabled GitHub Actions workflow is historical reference. Run local checks and include evidence in reviewed PRs.

Use `pnpm test:db` to verify real transactions and RLS on a disposable Cloud project.
`pnpm test:e2e` runs browser smoke tests and enables the private workflow journey
with synthetic accounts on that project. `pnpm db:types:cloud` generates shared
database types after replay. See the [Cloud verification setup](docs/infrastructure/supabase-cloud-preview.md#verification).

Web writes use shared [optimistic updates](docs/frontend/optimistic-updates.md)
with rollback, concurrent-change protection, and background revalidation.

Before enabling paid AI, configure a Gateway key with a $30 monthly cap and no
automatic refill, then add it to ignored `.env` and restart API/worker. The app
reserves spend transactionally, limits generated/edited output to 100 per month,
and never silently substitutes mock responses. Unknown provider outcomes retain
their reservation and are not automatically repeated.

Explore uses keyword search and catalog filters.

## Repository

```text
agents/           Entrypoint, domain guides, workflow, templates
apps/web/         React/Vite SPA
apps/api/         Fastify app and server
apps/ai-service/  Optional Python scaffold
packages/shared/  Schemas/types, compiled exports
supabase/         Auth/Storage config, ordered migrations and seed SQL
scripts/          Development/database commands
docs/             Product, architecture, contract, ERD, contribution rules
plans/            Backlog, task artifacts, historical plans
report/           Academic reports, preserved in their existing language
```

The [backlog](plans/backlog.md) tracks development tasks.

## Roles and team

Ordinary registration starts with a client profile. Clients discover, book, select photos and review. Existing photographers and studio managers can create studios. Each studio has its own membership and permissions under the same login. A manager can set up a photographer profile while retaining management access. Display specialties confer no access. Dedicated administrators use a verified Auth identity, a matching profile and a separately assigned administrative role. See the [authorization matrix](docs/backend/authorization-matrix.md).

| Member                  | Primary          | Support      |
| ----------------------- | ---------------- | ------------ |
| Phan Le Dang Khoa       | Frontend         | Tooling      |
| Nguyen Dang Khoi Nguyen | Tooling, docs    | Frontend, AI |
| Ha Thao Ly              | Database         | Backend      |
| Le Quoc Khai            | Backend          | Database     |
| Dao Thi Quynh Anh       | AI Search/CV, QA | Docs         |

## Refresh demo identities

The local seed assigns six fictional Vietnamese photographer identities. To preview a refresh of older demo profiles against a configured database, run `pnpm --filter api exec tsx src/refresh-demo-identities.ts`. A match requires the seeded Auth email, username, photography category, previous display names and previous biography. The preview lists the matching account and photographer IDs. After review, the same command with `--apply` updates only the display names and photographer biography. Obtain explicit approval before running the update against a hosted database.

## Demo media

Use synthetic accounts and permitted internal educational images. Record source, collected_at, and license_note and exclude personal contact information. The portfolio media endpoint checks current publication and moderation state before serving a managed Storage object.

Private brief/room/gallery/delivery files require authorization and expiring signed URLs. See contract 2.6 for paired thumbnails and image limits. No redistribution license is granted.
