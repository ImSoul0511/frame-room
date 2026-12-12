# Deploy FrameRoom on Cloudflare and Render

Cloudflare Workers Free serves the Vite build as static assets. A Render Free Web
Service runs Fastify and can run the background job consumer in the same instance.
Supabase Cloud supplies PostgreSQL, Auth, Storage and Realtime. Use an existing
project configured according to the [Supabase guide](supabase-cloud-preview.md).

Render spins down the Web Service after 15 minutes without incoming traffic.
The next request can take about a minute while it starts. The background
consumer also pauses during that interval. Booking maintenance and queued jobs
resume when the service wakes. See [Render Free limits](https://render.com/docs/free)
for shared instance hours, bandwidth and build minutes.

## 1. Deploy the API to Render

To deploy the existing GitHub `deploy` branch, use **New → Web Service**.
For a public repo, the **Public Git Repository** option accepts its URL and
supports manual deployments. For a private repo, Render needs a Git connection
authorized to read it. The start command must reference files in the Git commit
shown in the Render build log. See [Render Web Services](https://render.com/docs/web-services).

| Setting           | Value                                  |
| ----------------- | -------------------------------------- |
| Branch            | `deploy`                               |
| Runtime           | Node                                   |
| Instance type     | Free                                   |
| Root directory    | Leave blank to use the repository root |
| Start command     | `node apps/api/dist/server.js`         |
| Health check path | `/health`                              |

Use this build command as one line:

```sh
HUSKY=0 npx --yes pnpm@9.15.0 install --frozen-lockfile --prod=false && npx --yes pnpm@9.15.0 --filter 'api...' build
```

Render reads Node `22.19.0` from `.node-version` and provides `PORT`. The command
above starts the HTTP API and its built-in maintenance tasks. Set
`API_PUBLIC_ORIGIN` explicitly to the assigned Render URL for the existing GitHub
branch.

### Enable the background job consumer

When `render.yaml` and `scripts/start-hosted-api.mjs` are committed to a Git
branch that Render can access, use **New → Blueprint** and select that branch for
a new service. For an existing service, deploy the branch with those files and
set **Start Command** to `node scripts/start-hosted-api.mjs`. The script starts
both processes and forwards shutdown signals to both.

### Render environment variables

| Variable                    | Value                                                                                                                               |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `HOST`                      | `0.0.0.0`                                                                                                                           |
| `WEB_ORIGIN`                | Exact web origin without a trailing slash, such as `https://frameroom-web.my-subdomain.workers.dev`                                 |
| `DATABASE_URL`              | Connection string from Supabase **Connect**. Use the session pooler when connecting over IPv4.                                      |
| `SUPABASE_URL`              | Project URL from Supabase, such as `https://project-ref.supabase.co`                                                                |
| `SUPABASE_ANON_KEY`         | Publishable or anon key from that project                                                                                           |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret or service-role key from that project                                                                                        |
| `API_PUBLIC_ORIGIN`         | Exact API origin, such as `https://frameroom-api.onrender.com`. The branch with the Blueprint can default to `RENDER_EXTERNAL_URL`. |

Start with the settings above. Set `GROQ_API_KEY` or `AI_GATEWAY_API_KEY` if you
want to configure the corresponding AI provider, whose billing is separate from
hosting. `PHOTO_ENCODER_URL` is for a separately hosted photo search encoder.
Open `/health` on the Render URL after the deployment starts.

## 2. Deploy the web to Cloudflare

On the Cloudflare account, set up a `workers.dev` subdomain. The checked-in Worker
name is `frameroom-web`. Use the expected full web origin for Render's `WEB_ORIGIN`.

Create `.env.production.local` in the repository root. Copy the assigned Render
origin into `VITE_API_URL` and use the browser-safe Supabase settings:

```dotenv
VITE_SUPABASE_URL=https://project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=replace-with-publishable-or-anon-key
VITE_API_URL=https://frameroom-api.onrender.com
```

Build with Node 22.19.0 and pnpm 9.15.0. Run Wrangler from the local checkout to
upload the static assets on Cloudflare Free:

```sh
pnpm install --frozen-lockfile
pnpm --filter 'web...' build
npx --yes wrangler@latest login
npx --yes wrangler@latest deploy --config wrangler.web.jsonc
```

If the Worker receives a different origin than expected, update `WEB_ORIGIN` on
Render. In Supabase **Authentication → URL Configuration**, set the **Site URL**
to the actual web origin. Add the same origin with `/auth/callback` and
`/reset-password` appended as redirect URLs. See [Supabase Auth redirects](https://supabase.com/docs/guides/auth/redirect-urls).

## 3. Verify

1. Open `/health` on Render and check for `ok: true`. Open `/v1/config` and check
   that the Auth, database and Storage configuration flags are enabled.
2. Load and refresh `/explore` on the Cloudflare web origin. Sign in with a test
   account and open a page backed by the API.
3. Check the Render logs and verify a queued task after the service starts if
   you use an enabled background feature.
