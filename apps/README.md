# Backend applications

The App API and AI Question API are separate Node.js packages. Each can be installed,
built, tested, and run from its own directory; neither imports the legacy MongoDB server.

## Requirements

- Node.js 22.9 or newer (the dev/start scripts use Node's `--env-file-if-exists` option).
- npm.

## App API

```sh
cd apps/app-api
npm install
Copy-Item .env.example .env
# Replace the example DATABASE_URL in .env with your Neon pooled URL before migrate/dev.
npm run db:generate
npm run db:migrate
npm run dev
npm test
```

Default local address: `http://127.0.0.1:3001`.
Set `DATABASE_URL` in `.env` to a real Neon pooled connection string before running
the server or migrations. `db:generate` and tests do not connect to a database.

## AI Question API

```sh
cd apps/ai-question-api
npm install
Copy-Item .env.example .env
npm run dev
npm test
```

Default local address: `http://127.0.0.1:3002`.

Both servers provide `/health` and `/ready`. App API `/ready` checks PostgreSQL;
AI Question API readiness currently checks only its process and will include queue
dependencies in a later phase. AI provider credentials are not required yet.

## Environment variables

| Variable | Required | Default | Description |
|---|---:|---|---|
| `NODE_ENV` | No | `development` | One of `development`, `test`, `production`. |
| `HOST` | No | `127.0.0.1` | Local bind interface. Change for the hosting runtime as appropriate. |
| `PORT` | No | App API `3001`; AI API `3002` | Listening port; integer from 1 to 65535. |
| `LOG_LEVEL` | No | `info` | Pino level: `fatal`, `error`, `warn`, `info`, `debug`, `trace`, or `silent`. |
| `DATABASE_URL` | App API: Yes | None | PostgreSQL connection URL. Use Neon pooled endpoint and `sslmode=require` in deployed environments. |
| `DATABASE_MAX_CONNECTIONS` | App API: No | `1` | Per-instance Neon pool size, integer 1–5. Keep low for serverless deployments. |
| `DATABASE_IDLE_TIMEOUT_MS` | App API: No | `10000` | Close idle pool connections after this many milliseconds, integer 1000–60000. |
| `DATABASE_CONNECT_TIMEOUT_MS` | App API: No | `10000` | Connection timeout in milliseconds, integer 500–30000. |
| `ALARM_PENALTY_COINS` | App API: No | `100` | Fixed allowed alarm-problem penalty, integer 1–1,000,000. |
| `QUESTION_CORRECT_REWARD_COINS` | App API: No | `0` | Correct-answer reward, integer 0–1,000,000. Zero disables coin credits pending policy approval. |
| `AI_SERVICE_TOKEN` | AI API: Production | None | Shared server-to-server bearer secret, at least 32 characters. Required in production; never expose to Expo. |
| `AI_PROVIDER_MODE` | AI API: No | `mock` | `mock` or `live`; production must use `live`. |
| `OPENAI_API_KEY` | AI API: Live mode | None | OpenAI provider key; server-side only. |
| `ANTHROPIC_API_KEY` | AI API: Live mode | None | Anthropic provider key; server-side only. |
| `GOOGLE_AI_API_KEY` | AI API: Live mode | None | Google Gemini provider key; server-side only. |
| `OPENAI_MODEL` | AI API: No | `gpt-4o-mini` | Configurable OpenAI model ID. |
| `ANTHROPIC_MODEL` | AI API: No | `claude-3-5-haiku-latest` | Configurable Anthropic model ID. |
| `GEMINI_MODEL` | AI API: No | `gemini-2.0-flash` | Configurable Gemini model ID. |
| `AI_PROVIDER_TIMEOUT_MS` | AI API: No | `20000` | Per-provider timeout, integer 1000–60000. |
| `AI_PROVIDER_MAX_OUTPUT_TOKENS` | AI API: No | `2000` | Provider response cap, integer 128–8192. |

Unknown variables are ignored by current configuration. Later phases will add and
document validated queue variables. Never put secrets in Expo
`EXPO_PUBLIC_*` variables or commit a local `.env` file.

## Phase 1–8 scope

Both applications have independent Fastify foundations. App API now has a Neon
serverless PostgreSQL pool, Drizzle schema, generated migrations, and a database-aware
`/ready` endpoint. The App API also provides signup, login, logout, authenticated user
profile, account deletion, alarm CRUD, question retrieval/attempts, and coin account,
history, and spend routes at both the legacy paths and `/v1` paths. Alarm records are
scoped to the authenticated user, soft-deleted, paginated with `limit`/`skip`, and
support optional optimistic revision checks. Question responses never expose the
answer before an attempt; the authenticated attempt result/history reveals the correct
answer and explanation only after that user has submitted an answer. Attempt
submissions are idempotent and scored against the stored answer. Coin changes update
the account and append-only ledger in one transaction. Alarm penalties default to 100
coins, while correct-answer rewards default to 0 until the reward policy is approved.
Passwords are stored as salted scrypt hashes; opaque bearer tokens are stored as
SHA-256 hashes. Signup is limited to 10 attempts per IP per hour, and login to 5
attempts per IP/account per 10 minutes. These counters are stored in PostgreSQL.

Account deletion anonymizes the user record, revokes its sessions, and removes user
settings. Coin history and other records are retained pending a product/legal retention
decision; this behavior should be confirmed before production launch. The AI API
intentionally has no database dependency. Its internal generation endpoint requires
`x-service-token` and validates structured question output, but generation remains
unavailable until provider orchestration is implemented. OpenAI, Anthropic, Gemini, and
mock provider adapters are available without adding provider SDK dependencies; tests
stub HTTP responses and do not call paid APIs. The existing `fastify/` directory remains
the legacy MongoDB development server and is not imported or modified.

Migrations can be generated without Neon credentials. Applying migrations, starting App
API, and a live database readiness check require a valid `DATABASE_URL`. No live Neon
connection or migration application has been performed. Payment charging is disabled
until a real provider is configured; model validation pipeline, provider orchestration,
inter-server integration, and Vercel handlers remain for later phases.
