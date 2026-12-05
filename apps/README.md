# Backend applications

The App API and AI Question API are separate Node.js packages. Each can be installed,
built, tested, and run from its own directory; neither imports the legacy MongoDB server.

## Requirements

- Node.js 22.9 or newer (the dev/start scripts use Node's `--env-file-if-exists` option).
- npm.

## App API

The social-auth schema migration `0003_sad_fat_cobra.sql` adds authentication
account, challenge, and email-token storage and backfills password-based login
methods without deleting users. Apply migrations before deploying the corresponding
App API code. Migration `0004_nosy_titania.sql` adds the product, event, refund-review,
and administrator audit schema and permits a payment price to be unknown (`null`).
Existing payment responses retain their previous shape when a price is known; older
clients need updating before receiving an unknown price. RevenueCat sandbox processing
is implemented but remains disabled by default; it has not been validated with a
deployed PostgreSQL database, concurrent connections, or actual store transactions.
Neither migration has been applied to a deployed PostgreSQL database in this workspace.
Social login and account linking are available when explicitly enabled. Their
providers and challenge flow have only been tested with mock or locally signed
credentials, not against real providers or PostgreSQL.

```sh
cd apps/app-api
npm install
Copy-Item .env.example .env
# Use a loopback PostgreSQL URL for local development or a Neon pooled URL for deployment.
npm run db:generate
npm run db:migrate
npm run dev
npm test
```

Default local address: `http://127.0.0.1:3001`.
Loopback PostgreSQL URLs (`localhost`, `127.0.0.1`, or `::1`) use the standard
node-postgres driver; other PostgreSQL URLs use the Neon serverless driver. Use a
Neon pooled connection string with `sslmode=require` in deployed environments.
`db:generate` and tests do not connect to a database.

## AI Question API

```sh
cd apps/ai-question-api
npm install
Copy-Item .env.example .env
npm run dev
npm test
```

Default local address: `http://127.0.0.1:3002`.
For local inter-server requests, set the same `AI_SERVICE_TOKEN` in both `.env` files.
The App API also uses a separate `CRON_SECRET` for scheduled worker requests.

Both servers provide `/health` and `/ready`. App API `/ready` checks PostgreSQL;
AI Question API readiness checks process availability and does not make billable
provider calls. The AI API runs its deterministic mock pipeline by default. Live mode
requires keys for all three model providers.

## Environment variables

| Variable | Required | Default | Description |
|---|---:|---|---|
| `NODE_ENV` | No | `development` | One of `development`, `test`, `production`. |
| `HOST` | No | `127.0.0.1` | Local bind interface. Change for the hosting runtime as appropriate. |
| `PORT` | No | App API `3001`; AI API `3002` | Listening port; integer from 1 to 65535. |
| `LOG_LEVEL` | No | `info` | Pino level: `fatal`, `error`, `warn`, `info`, `debug`, `trace`, or `silent`. |
| `DATABASE_URL` | App API: Yes | None | PostgreSQL connection URL. Use Neon pooled endpoint and `sslmode=require` in deployed environments. |
| `DATABASE_MAX_CONNECTIONS` | App API: No | `1` | Per-instance PostgreSQL pool size, integer 1–5. Keep low for serverless deployments. |
| `MOCK_COIN_PURCHASES` | App API: No | `disabled` | Set to `enabled` only on a trusted local development server with a loopback PostgreSQL URL. Credits are fictitious and recorded in the ledger; no store payment occurs. Forbidden outside development and with non-loopback DB URLs. |
| `LOCAL_QUESTION_WORKER` | App API: No | `disabled` | Set to `enabled` to process local queued generation jobs automatically. Requires development mode, a loopback DB, and `AI_SERVICE_TOKEN`; never enabled for serverless deployments. |
| `DATABASE_IDLE_TIMEOUT_MS` | App API: No | `10000` | Close idle pool connections after this many milliseconds, integer 1000–60000. |
| `DATABASE_CONNECT_TIMEOUT_MS` | App API: No | `10000` | Connection timeout in milliseconds, integer 500–30000. |
| `ALARM_PENALTY_COINS` | App API: No | `100` | Fixed allowed alarm-problem penalty, integer 1–1,000,000. |
| `QUESTION_CORRECT_REWARD_COINS` | App API: No | `0` | Correct-answer reward, integer 0–1,000,000. Zero disables coin credits pending policy approval. |
| `SOCIAL_AUTH_MODE` | App API: No | `disabled` | `disabled`, `mock`, or `live`; mock is forbidden in production. |
| `EMAIL_DELIVERY_MODE` | App API: No | `disabled` | `disabled` or `mock`; mock is forbidden in production. No live email adapter exists yet. |
| `APPLE_CLIENT_IDS` | App API: Live social | None | Comma-separated Apple bundle/service client IDs accepted as ID token audiences. |
| `GOOGLE_CLIENT_IDS` | App API: Live social | None | Comma-separated Google OAuth client IDs accepted as ID token audiences. |
| `NAVER_CLIENT_ID` | App API: Live social | None | Naver application client ID. |
| `NAVER_CLIENT_SECRET` | App API: Live social | None | Naver server-only client secret. |
| `REVENUECAT_MODE` | App API: No | `disabled` | `disabled` or `sandbox`; sandbox is forbidden when `NODE_ENV=production`. |
| `REVENUECAT_WEBHOOK_AUTH` | App API: Sandbox | None | Full Authorization header configured in RevenueCat, at least 32 characters; server secret. |
| `REVENUECAT_APP_IDS` | App API: Sandbox | None | Comma-separated RevenueCat app IDs allowed to generate sandbox credits. |
| `AI_SERVICE_TOKEN` | Both APIs: Production | None | Shared server-to-server bearer secret, at least 32 characters. Set the same value in both deployments; never expose to Expo. |
| `CRON_SECRET` | App API: Production | None | Separate Vercel Cron bearer secret, at least 32 characters. Vercel sends it as `Authorization: Bearer ...`. |
| `AI_QUESTION_API_URL` | App API: No | `http://127.0.0.1:3002` | AI Question API base URL used by the App API worker. |
| `AI_QUESTION_API_TIMEOUT_MS` | App API: No | `120000` | App-to-AI request deadline in milliseconds, integer 1000–160000. |
| `QUESTION_GENERATION_JOB_TTL_HOURS` | App API: No | `24` | Lifetime for queued generation jobs, integer 1–168. Expired and stale jobs fail instead of retrying to avoid duplicate provider charges. |

| `AI_PROVIDER_MODE` | AI API: No | `mock` | `mock` or `live`; production must use `live`. |
| `QUESTION_GENERATOR_PROVIDER` | AI API: No | `openai` | Writer model in live mode: `openai`, `anthropic`, or `gemini`. The other two providers review each candidate. |
| `OPENAI_API_KEY` | AI API: Live mode | None | OpenAI provider key; required with the other two keys in live mode; server-side only. |
| `ANTHROPIC_API_KEY` | AI API: Live mode | None | Anthropic provider key; required with the other two keys in live mode; server-side only. |
| `GOOGLE_AI_API_KEY` | AI API: Live mode | None | Google Gemini provider key; required with the other two keys in live mode; server-side only. |
| `OPENAI_MODEL` | AI API: No | `gpt-6-luna` | Configurable OpenAI model ID. |
| `ANTHROPIC_MODEL` | AI API: No | `claude-haiku-4-5-20251001` | Configurable Anthropic model ID. |
| `GEMINI_MODEL` | AI API: No | `gemini-3.1-flash-lite` | Configurable Gemini model ID. |
| `AI_PROVIDER_TIMEOUT_MS` | AI API: No | `20000` | Per-provider timeout, integer 1000–60000. |
| `AI_PROVIDER_MAX_OUTPUT_TOKENS` | AI API: No | `2000` | Provider response cap, integer 128–8192. |
| `AI_MAX_JOB_TOKENS` | AI API: No | `40000` | Per-generation aggregate reported token cap, integer 1000–100000. Requests fail closed when exceeded. |
| `AI_MAX_CONCURRENT_PROVIDER_CALLS` | AI API: No | `6` | Per-process provider-call concurrency, integer 1–20; this is not a global Vercel quota. |
| `AI_JOB_TIMEOUT_MS` | AI API: No | `100000` | Overall generation deadline, integer 5000–150000; set below the deployed function's maximum duration. |

### Question preparation and pricing

The migration `0007_jazzy_jean_grey.sql` initializes a request price and penalty
of one coin each. An authenticated administrator can read or update both at
`GET/PUT /v1/admin/question-request-price`; PUT accepts
`{"price":1,"penalty":1,"reason":"..."}`
and records the change in the admin audit log.
The app requests a preparation when an enabled alarm is created or its prompt/
difficulty changes, and requests the next preparation after a prepared question
is submitted. `POST /v1/question-preparations` is idempotent and charges the
configured request price plus penalty in one transaction. Matching open
preparations are reused. Generation failure refunds both amounts; changing
settings or cancelling a ready preparation refunds only the penalty, while
disabling/deleting a still-pending unprovided preparation refunds both; a correct
answer refunds the penalty in the same transaction as the idempotent attempt.
Wrong answers and give-ups have no second penalty debit. `GET` polls a local
alarm's preparation and `DELETE` cancels an unused preparation. The legacy free
recommendation and generation-job creation routes are disabled by the deployed
App API.

`0008_dear_bloodaxe.sql` adds the preparation ledger and settings snapshot.
Local alarm configuration remains device-stored; therefore offline edits and
deletions cannot be synchronized/refunded until the client reconnects. Failed
or insufficient-funds preparation does not roll back the saved alarm; the
question is retried when the user enters solving. Refunds that would exceed the
account's one-billion-coin limit fail transactionally and need a later retry
after balance capacity is available.

Unknown variables are ignored by current configuration. Never put secrets in Expo
`EXPO_PUBLIC_*` variables or commit a local `.env` file.

For `gpt-6-luna`, OpenAI requests use `max_completion_tokens`,
`reasoning_effort: none` and strict role-specific JSON Schema output. Explicit
model overrides retain the previous JSON-mode request behavior. Anthropic and Gemini
requests use role-specific JSON schemas derived from the server's Zod schemas.
Unsupported wire-schema constraints and cross-field rules remain enforced by the
server after parsing. Gemini reported output usage includes thinking tokens when
available, so the existing aggregate token budget includes them. Provider diagnostics
contain only completion metadata, token counts, and sanitized validation issue paths
and codes; they do not contain raw prompts or responses.

### RevenueCat sandbox (in progress)

The webhook endpoint is not registered unless `REVENUECAT_MODE=sandbox` is explicitly
set in a non-production environment. It cannot be enabled with `NODE_ENV=production`,
including Vercel deployments using that value. Use a separate sandbox database; never
point a sandbox instance at production data. Configure a separate, high-entropy Authorization header in RevenueCat and the
same complete header value in `REVENUECAT_WEBHOOK_AUTH`; configure the RevenueCat app
IDs in `REVENUECAT_APP_IDS`. Only `SANDBOX` Apple and Google consumable transactions
can credit coins. `TEST_STORE`, production, subscription, transfer, unidentified,
and ambiguous events are recorded for review, not credited. Configure RevenueCat's
restore behavior to keep purchases with the original App User ID. A logged-in user's
UUID must be the App User ID; anonymous identities cannot receive credits.

`GET /v1/store-coin-products` returns active, current database product metadata
without prices. The application must obtain localized prices from the store. The old
`/coin-products` and `/v1/coin-products` still return legacy placeholder products and
prices for compatibility; do not use them to sell products. No products are seeded
automatically. An authenticated administrator can create product versions using
`PUT /v1/admin/coin-products/{code}` with the product metadata, per-store IDs, active
flag, display order and an audit reason; the allowed amounts are 100, 500 and 1000
respectively. `GET /v1/admin/coin-products` lists version history. Admin role assignment
must be performed through a controlled database operation, never a public signup API.
The Expo purchase flow is not yet implemented.

Purchase events are keyed by both event ID and store transaction ID. Transactional
ledger writes and duplicate handling are exercised against embedded PostgreSQL in
tests, not against Neon or multiple PostgreSQL connections. Refunds are recovered
in full only when the reported refund amount and currency match the original payment
and the balance is sufficient. Multi-unit purchases are held for review rather than
assuming the refunded quantity. Otherwise recovery is deferred for review; a refund
before its purchase, a repeated refund after reversal, or other ambiguous event is
also held. Administrators can list pending refund reviews using `GET /v1/admin/refunds`
and approve a bounded recovery or reject it with a reason using
`POST /v1/admin/refunds/{id}`. Decisions and outstanding amounts are audited.
General event-review and replay tooling are not yet implemented, so inspect
event records and do not enable even sandbox processing without an operational
reconciliation procedure. Real store events and production processing remain unverified
and production sales must not be enabled.

The test suite also contains an opt-in multi-connection PostgreSQL concurrency test.
Use a **dedicated disposable test database**, never production. Set `TEST_DATABASE_URL`
to its connection URL and `ALLOW_TEST_DATABASE_SCHEMA_CREATE=1` before `npm test`.
The test creates a uniquely named schema, applies migrations to that schema, and drops
only that schema afterward. It is skipped if either variable is absent. This test has
not been run against Neon in this workspace.

### Expo integration guide (not connected to the UI yet)

The app uses Expo SDK 58 and React Native 0.88. The installed native packages are
`expo-apple-authentication` ~58.0.3, `expo-auth-session` ~58.0.20 and
`react-native-purchases` 11.x. RevenueCat's Expo guide recommends SDK 11 when using
CocoaPods; SDK 12 uses Expo's experimental Swift Package Manager support. Apple
Sign In capability and its config plugin are enabled. The existing EAS
`development` profile uses a development client; rebuild it after native changes.
Expo Go and a successful config parse do not validate native purchase flows.

1. Configure Apple Sign In for the iOS bundle ID, Google OAuth clients and permitted
   redirects for each platform, and Naver Login callback URLs. Set the corresponding
   App API settings from the environment table. Never place Naver's client secret in
   the app. Before choosing a Google SDK or OAuth flow, verify it can supply the
   server-issued nonce and return an ID token with an accepted audience; this has not
   been validated on either mobile platform.
2. Obtain a fresh server challenge immediately before each social sign-in. Keep its
   `proof` private; pass `challenge` as Apple/Google nonce or Naver state. For Naver,
   verify the returned state locally and send the authorization code to the server;
   the server exchanges it with the secret. Pass Apple's first-login name when
   available. Cancellation must not create a session.
3. Parse a successful social login using the existing login response schema and reuse
   `withSessionLock` and `saveSession` as the password login does. Native sessions are
   already stored in SecureStore; the web session intentionally lives only in memory.
   Never use a provider token as the App API bearer token. For account linking use the
   authenticated link challenge and endpoint rather than matching email addresses.
4. Configure separate RevenueCat projects, store products and app keys for sandbox
   and production. Put only platform-specific **public SDK keys** in
   `EXPO_PUBLIC_*`; the webhook authorization and all provider secrets stay on the
   server. Set restore behavior to **Keep with original App User ID**.
5. After App API login, initialize/synchronize RevenueCat with the authenticated
   user's UUID before allowing purchase. Disable purchases while logging out or
   switching accounts and verify the SDK identity after each change. Match
   `/v1/store-coin-products` store IDs to RevenueCat offerings and display the
   store-provided localized price, not the legacy fixed-price endpoint.
6. A purchase callback is not proof of a coin credit. Show a pending state and
   refresh the authenticated coin balance/payment history until the webhook has
   processed or an error is surfaced. Handle user cancellation separately. Trigger
   `restorePurchases` only from a user action; restore must not create a new credit.
   Transfers, anonymous IDs and unsupported stores require manual review.

The current login and charge screens do not yet implement these steps. The legacy
charge screen can optionally issue fictitious local credits when `MOCK_COIN_PURCHASES=enabled`.
It is disabled by default and must never be used for real purchases. Any authenticated
account on a mock-enabled server can request test credits, so do not expose that server
to untrusted users or connect it to real user data. Restart App API after changing the
setting. No Apple, Google, Naver, RevenueCat,
App Store or Play sandbox credentials were configured or tested here. RevenueCat
Test Store events are currently held for review rather than credited.

References: [Expo Apple authentication](https://docs.expo.dev/versions/latest/sdk/apple-authentication/),
[Expo OAuth](https://docs.expo.dev/guides/authentication/),
[Expo Google authentication](https://docs.expo.dev/guides/google-authentication/),
[RevenueCat Expo](https://www.revenuecat.com/docs/getting-started/installation/expo),
[RevenueCat customer IDs](https://www.revenuecat.com/docs/customers/identifying-customers),
and [purchase restoration](https://www.revenuecat.com/docs/getting-started/restoring-purchases).

### Social authentication

For isolated local development only, `SOCIAL_AUTH_MODE=mock` enables fixed test
credentials `development-apple`, `development-google`, and `development-naver`.
Never expose a mock-enabled server to untrusted users. The default is disabled.
Live mode requires all four provider settings; real provider configuration and
end-to-end testing have not been performed.

Start a login with `POST /v1/auth/social/{provider}/challenge`. For linking, use the
authenticated `POST /v1/users/me/accounts/{provider}/challenge`. Keep `proof` private
in the app, send `challenge` to the provider as Apple/Google nonce or Naver state, and
submit `challengeId`, `proof`, `challenge`, plus `idToken` (Apple/Google) or `code`
(Naver) to the login route or authenticated `/v1/users/me/accounts/link` (which also
requires `provider`). Apple may additionally send its first-login `displayName`.
Each challenge is bound to the purpose, provider and user and can be consumed once.
Google credentials must contain the requested nonce; the chosen client OAuth flow
must support nonce. List or remove methods with `/v1/users/me/accounts` and
`DELETE /v1/users/me/accounts/{provider}`. Each user may link one account per provider;
the last login method cannot be removed. Matching email never automatically links users.

### Email and password

Authenticated users may request a verification token with
`POST /v1/auth/email/resend`, then submit it to `POST /v1/auth/email/verify`.
`POST /v1/auth/password/reset/request` accepts an email and returns the same 202 for
known and unknown addresses; only verified email accounts with a password are eligible.
Complete a reset with `POST /v1/auth/password/reset`, or use the authenticated
`POST /v1/auth/password/change`. Password changes and resets revoke all sessions.
The existing name/password login does not require verified email.

The in-memory mock email provider is for isolated development and tests only and
has no mailbox endpoint; tests can inspect its messages through dependency injection.
Production rejects mock mode. No live delivery provider is implemented, so with
delivery disabled the API returns 503 when email delivery is needed. Email tokens
are stored hashed, expire, and are single-use; real PostgreSQL behavior has not been
tested in this workspace.

## Vercel deployment

Create two Vercel projects from the repository and set their Root Directory to
`apps/app-api` and `apps/ai-question-api` respectively. Vercel detects each Fastify
application from `src/server.ts`; each `vercel.json` sets a 180-second function maximum.
Each API also serves its OpenAPI 3.0 document at `/openapi.json`, which can be imported
into Swagger UI or other OpenAPI tooling.
The App API configuration runs the authenticated worker GET route every minute in
production. It claims and processes at most one database job per invocation; the
PostgreSQL job row remains the durable queue if an invocation fails.

Configure App API environment variables per environment:

- `DATABASE_URL`: Neon pooled PostgreSQL URL (`sslmode=require`).
- Apply checked-in Drizzle migrations against the target database before directing
  traffic; migrations are not run from serverless function startup.
- `AI_QUESTION_API_URL`: deployed AI Question API origin.
- `AI_SERVICE_TOKEN`: the same random secret configured on the AI Question API.
- `CRON_SECRET`: a different random secret; Vercel sends it as a Bearer token.
- `NODE_ENV=production`.

Configure AI Question API environment variables per environment:

- `AI_SERVICE_TOKEN`: same secret as App API.
- `AI_PROVIDER_MODE=live`.
- `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, and `GOOGLE_AI_API_KEY`.
- `NODE_ENV=production`.

Keep the AI job deadline (`AI_JOB_TIMEOUT_MS`, default 100 seconds) and App-to-AI
deadline (`AI_QUESTION_API_TIMEOUT_MS`, default 120 seconds) below the configured
function maximum, and confirm the Vercel plan supports 180-second functions. Cron jobs
run only on production deployments. Preview deployments should use separate Neon
branches and provider credentials. For higher throughput than one job per minute,
replace the scheduled trigger with a managed queue while retaining the PostgreSQL
claim/lease flow. No Vercel project has been linked or deployed from this workspace.

## Phase 1–12 scope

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
intentionally has no database dependency. Its authenticated internal generation
endpoint runs a strict JSON/Zod pipeline: one configured writer, two reviews from
the other providers, unanimous pass criteria, and at most one regeneration. It
rejects malformed or mismatched questions and invalid review output, retries transient
provider failures once, enforces an aggregate reported-token cap, limits concurrent
provider calls per process, and returns token usage metadata. Mock mode exercises the
same contract but its repeated mock reviews are deterministic and are not independent
model validation. Provider tests stub HTTP and do not call paid APIs. The existing
`fastify/` directory remains the legacy MongoDB development server and is not imported
or modified.

The App API accepts authenticated, idempotent `POST /v1/question-generation-jobs`
requests referencing an enabled, owned alarm, returns `202`, and provides owner-scoped
status polling. A database-backed worker claims queued jobs with `FOR UPDATE SKIP LOCKED`,
calls the AI API with the shared server token, validates the response again, and stores
the question and job success atomically. The internal worker endpoint is
`POST /internal/v1/question-generation-jobs/process`; it processes one job per call and
requires the same `x-service-token`. The Vercel Cron GET route is protected by the
separate `CRON_SECRET` and configured for production once per minute. Local development
can invoke the worker endpoint manually or set `LOCAL_QUESTION_WORKER=enabled` after
configuring the same `AI_SERVICE_TOKEN` on both servers. Uncertain AI failures become terminal instead
of retrying the same job, to avoid duplicate billable generations.

### Question recommendations

Authenticated clients can submit `POST /v1/question-recommendations` with a UUID
`requestId`, a `studyPrompt` of at most 50 characters, and `difficulty` set to
`쉬움`, `보통`, `어려움`, or `커스텀`. For `커스텀`, include a nonempty
`customDifficulty` of at most 200 characters; omit it for the other levels.
Reusing a request ID with the same input returns the same recommendation; reuse
with different input returns 409. Poll `GET /v1/question-recommendations/{id}`
when the response is `queued` or `running`. `ready` includes one question without
its answer or explanation; `failed` includes a failure code. The existing worker
must run to process queued jobs.

For standard difficulties, the user's first non-give-up attempt for each tagged
question is used to calculate the correct rate over the 20 most recent distinct
questions sharing at least one inferred topic tag. With fewer than five results,
the requested difficulty is used; otherwise at least 70% correct raises it by one
level and at most 40% lowers it by one level, bounded by 쉬움 and 어려움.
Custom-difficulty questions and give-ups are excluded from this calculation.
The originally assigned difficulty of each question is never changed.

An optional integer `challengePercent` from 0 to 100 defaults to 0. For a standard
difficulty below 어려움, each new request has approximately that probability of
first searching one level above the adjusted level. If no suitable higher-level
question is found, the normal level is searched and, if necessary, generated.
The percentage is a probability, not a guarantee for a small number of questions.
`커스텀` does not use adaptive or challenge levels. The Expo alarm form stores this
setting per alarm on the device and sends it with each recommendation request; it
does not synchronize local alarm settings across devices.

The AI service infers topic tags and checks the relevance of accessible, unseen
questions at the selected level. Search is approximate: only tagged public
or owned questions are considered, up to 20 candidates are fetched and candidates
that exceed the 16,000-byte analysis input limit are skipped. Existing questions
without tags are not considered. The AI checks custom difficulty against the
candidate text and stored description. If no suitable candidate is selected, a
job is queued; on success its question, tags, recommendation delivery, and job
status are committed together. A user's delivered questions are not recommended
again. Failed analysis returns an error rather than queuing an unverified fallback.
Generated questions are private to their owner under the existing access rules.
If the completion transaction fails, its question, tags, and delivery roll back;
the job can remain `running` until a later worker invocation marks it timed out.

Live recommendation analysis uses the configured OpenAI model and may make one
tagging call and, when candidates exist, one suitability call before any generation
calls. This is separate from the Q-3C single-run guard and token budget; no
per-user recommendation spending limit is currently implemented. Configure
provider-side spending limits and an appropriate gateway rate limit before exposing
this endpoint publicly. Model-based matching and cross-review do not establish
independently verified factual correctness. Deploy the new migration before using
the feature; migrations are not applied automatically by the test tool.

For `POST /v1/question-attempts`, either supply `submittedAnswer` or send
`giveUp: true` with `submittedAnswer: null`. A give-up is stored separately,
reveals the answer and explanation to that user, grants no answer reward, and
does not count toward the adaptive level. Use a stable `requestId` when retrying
a submission. The Expo alarm flow now obtains recommendations and submits attempts
to the server; it no longer grades its dummy questions locally.
Point the Expo `EXPO_PUBLIC_API_URL` to this App API, authenticate against it,
apply the migrations, and run the generation worker before using the alarm flow.
Attempt recording and coin spending remain separate requests and are not an atomic
transaction if the app stops between them.

The cross-server integration test uses both Fastify apps in-process and the mock
provider; it exercises authentication, queued-job processing, response validation,
polling, idempotent replay, and upstream validation failure without Neon or paid API
credentials. Run package tests first so both `dist/` folders exist, then from the
repository root run:

```sh
node --test apps/integration-tests/*.test.js
```

### Q-3C single-run integration tool

This opt-in tool uses the actual App API worker, repository and AI pipeline, with
in-process Fastify routing and a local `pg` Drizzle driver rather than the Neon
WebSocket driver. It does not start a server. It sends a synthetic English
vocabulary question to OpenAI, Claude and Gemini and may incur charges.
It is not a production or Neon deployment test.

The tool rejects anything other than `TEST_DATABASE_URL` pointing to
`127.0.0.1:5432/study_alarm_test`, including URL query options, and requires a
username and password. It rejects a `DATABASE_URL` with the same database name
or ambiguous query options. The database must already contain exactly the seven
matching Drizzle migration records; the tool never migrates or deletes data.
The job-creation API and scoped claim run in one transaction, so other workers
cannot observe the job while queued; the test worker processes the preclaimed job.
It cannot expire, claim or complete other jobs. An advisory lock prevents
concurrent Q-3C runs.

Build both packages first. Only after approving live provider calls and test DB
writes, run the following in PowerShell from the repository root:

```powershell
Set-Location apps\ai-question-api
npm run build
Set-Location ..\app-api
npm run build
$env:NODE_ENV = 'test'
$env:Q3C_ALLOW_TEST_DATABASE = 'study_alarm_test'
$env:Q3C_CONFIRM = 'RUN_ONCE'
npm run test:integration:q3c
Remove-Item Env:\Q3C_CONFIRM
```

The App API `.env` or process environment must provide `TEST_DATABASE_URL`,
`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, and `GOOGLE_AI_API_KEY` (or
`GOOGLE_API_KEY`). Do not commit these values. Explicit model overrides must match
the tool's fixed models. The guard allows one OpenAI generation, one Claude review
and one Gemini review, without retries or regeneration. Its HTTPS transport does
not follow redirects. Output caps are 1024, 512 and 512 respectively; Gemini's cap
includes thinking and the test requests `thinkingLevel: minimal`, not a separate
numeric thinking budget. The test only saves a question after both independent
reviews pass.

The optional `Q3C_OPENAI_MAX_REQUEST_BYTES`, `Q3C_ANTHROPIC_MAX_REQUEST_BYTES`,
and `Q3C_GEMINI_MAX_REQUEST_BYTES` variables set individual UTF-8 request-body
limits. Each defaults to 8192 bytes and accepts integers from 1 to 16384; invalid
values generate a warning and use the default. The whole JSON body, including
schemas, counts toward the limit. These byte limits are not token limits and do not
guarantee a monetary spending cap; configure provider-side spending limits too.
Usage-based estimates use published standard token prices for the three fixed models
and report `unknown` if usage or a model price is missing. They are not actual
charges and exclude tier, tax, caching and other billing differences.

The tool leaves identifiable test user, session, alarm and job rows in the test
database, plus a question only on success. A failure before job creation can leave
the test user/session/alarm; a provider failure normally leaves a failed job; a
database or process failure can leave a running job. No cleanup is automatic.
The output omits secrets and includes safe identifiers, review results and usage.
Successful readback observes the transaction commit; it does not test rollback.

Migrations can be generated without Neon credentials. Applying migrations, starting App
API, and a live database readiness check require a valid `DATABASE_URL`. No live Neon
connection, migration application, live model-provider call, or Vercel deployment has
been performed. Payment charging is disabled until a real provider is configured.
