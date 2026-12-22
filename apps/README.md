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
clients need updating before receiving an unknown price. Direct App Store / Google Play
purchase verification is implemented but remains disabled by default; it has not been
validated with a deployed PostgreSQL database, concurrent connections, or actual store
transactions. Migration `0010_store_payments.sql` renames the former third-party event
storage to `store_events` and `payments.store_account_ref` without deleting rows; apply
it before deploying the corresponding code.
Neither migration has been applied to a deployed PostgreSQL database in this workspace.
Social login and account linking are available when explicitly enabled. Their
providers and challenge flow have only been tested with mock or locally signed
credentials, not against real providers or PostgreSQL.

Password accounts now require an email address and sign in with email rather than
name. Existing password accounts without an email cannot sign in until an operator
assigns them a unique email address. Configure `EMAIL_DELIVERY_MODE=smtp` with an SMTP
account (e.g. a Gmail address and its free app password) to send real registration codes.
The app blocks new registration while email delivery is unavailable. After account
creation it signs in and requests the code; if delivery fails, the user can sign in
and retry from the profile's email verification screen. Verification is not required
for an existing session. The API and app must be deployed together for this login
contract change.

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

Vercel production builds run `npm run vercel-build` (see `apps/app-api/vercel.json`), which applies
pending migrations with the deployment's `DATABASE_URL` before the new code goes live. A failed
migration fails the build, so the previous deployment keeps serving. Preview builds skip this step;
use `npm run db:migrate` for other databases.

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
The App API also uses a separate `_SECRET` for scheduled worker requests.

Both servers provide `/health` and `/ready`. App API `/ready` checks PostgreSQL;
AI Question API readiness checks process availability and does not make billable
provider calls. The AI API runs its deterministic mock pipeline by default. Live mode
requires keys for all three model providers.

## Environment variables

| Variable                            |              Required | Default                       | Description                                                                                                                                                                                                                          |
| ----------------------------------- | --------------------: | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`                          |                    No | `development`                 | One of `development`, `test`, `production`.                                                                                                                                                                                          |
| `HOST`                              |                    No | `127.0.0.1`                   | Local bind interface. Change for the hosting runtime as appropriate.                                                                                                                                                                 |
| `PORT`                              |                    No | App API `3001`; AI API `3002` | Listening port; integer from 1 to 65535.                                                                                                                                                                                             |
| `LOG_LEVEL`                         |                    No | `info`                        | Pino level: `fatal`, `error`, `warn`, `info`, `debug`, `trace`, or `silent`.                                                                                                                                                         |
| `DATABASE_URL`                      |          App API: Yes | None                          | PostgreSQL connection URL. Use Neon pooled endpoint and `sslmode=require` in deployed environments.                                                                                                                                  |
| `DATABASE_MAX_CONNECTIONS`          |           App API: No | `1`                           | Per-instance PostgreSQL pool size, integer 1–5. Keep low for serverless deployments.                                                                                                                                                 |
| `MOCK_COIN_PURCHASES`               |           App API: No | `disabled`                    | Enables fictitious credits with no store payment. In development, requires a loopback PostgreSQL URL. In production, requires `MOCK_COIN_PURCHASE_USER_IDS`; only those accounts can see or redeem mock products. Keep `STORE_PURCHASE_MODE=disabled`. |
| `MOCK_COIN_PURCHASE_USER_IDS`       |           App API: No | None                          | Comma-separated user UUID allowlist required when mock purchases are enabled in production. Never use a broad/global production mock switch. |
| `LOCAL_QUESTION_WORKER`             |           App API: No | `disabled`                    | Set to `enabled` to process local queued generation jobs automatically. Requires development mode, a loopback DB, and `AI_SERVICE_TOKEN`; never enabled for serverless deployments.                                                  |
| `DATABASE_IDLE_TIMEOUT_MS`          |           App API: No | `10000`                       | Close idle pool connections after this many milliseconds, integer 1000–60000.                                                                                                                                                        |
| `DATABASE_CONNECT_TIMEOUT_MS`       |           App API: No | `10000`                       | Connection timeout in milliseconds, integer 500–30000.                                                                                                                                                                               |
| `ALARM_PENALTY_COINS`               |           App API: No | `100`                         | Fixed allowed alarm-problem penalty, integer 1–1,000,000.                                                                                                                                                                            |
| `QUESTION_CORRECT_REWARD_COINS`     |           App API: No | `0`                           | Correct-answer reward, integer 0–1,000,000. Zero disables coin credits pending policy approval.                                                                                                                                      |
| `SOCIAL_AUTH_MODE`                  |           App API: No | `disabled`                    | `disabled`, `mock`, or `live`; mock is forbidden in production.                                                                                                                                                                      |
| `SOCIAL_AUTH_PROVIDERS`             |           App API: No | all three                     | Comma list of `apple`, `google`, `naver` enabled in live mode; credentials are required only for listed providers.                                                                                                                   |
| `EMAIL_DELIVERY_MODE`               |           App API: No | `disabled`                    | `disabled`, `mock` (logs codes to the server console; forbidden in production) or `smtp` (real mail through any SMTP server, e.g. free Gmail SMTP). |
| `SMTP_HOST` / `SMTP_PORT`           |       App API: `smtp` | `smtp.gmail.com` / `465`      | SMTP server. Port 465 uses implicit TLS; other ports use STARTTLS. |
| `SMTP_USER` / `SMTP_PASSWORD`       |       App API: `smtp` | None                          | SMTP login. For Gmail, enable 2-step verification and create an app password; server secret. |
| `EMAIL_FROM`                        |           App API: No | `SMTP_USER`                   | Sender shown to the recipient, e.g. `Learning Alarm <you@gmail.com>`. Gmail sends as the authenticated account. |
| `APPLE_CLIENT_IDS`                  |  App API: Live social | None                          | Comma-separated Apple bundle/service client IDs accepted as ID token audiences.                                                                                                                                                      |
| `GOOGLE_CLIENT_IDS`                 |  App API: Live social | None                          | Comma-separated Google OAuth client IDs accepted as ID token audiences.                                                                                                                                                              |
| `NAVER_CLIENT_ID`                   |  App API: Live social | None                          | Naver application client ID.                                                                                                                                                                                                         |
| `NAVER_CLIENT_SECRET`               |  App API: Live social | None                          | Naver server-only client secret.                                                                                                                                                                                                     |
| `STORE_PURCHASE_MODE`               |           App API: No | `disabled`                    | `disabled` (mock/disabled coin purchases), `sandbox` (credits only Apple Sandbox / Google test purchases; forbidden when `NODE_ENV=production`) or `live` (credits only real purchases). Requires at least one store below.          |
| `APPLE_IAP_BUNDLE_ID`               |  App API: Apple store | None                          | iOS bundle ID; purchases and notifications for other bundle IDs are rejected.                                                                                                                                                        |
| `APPLE_IAP_APP_ID`                  |           App API: No | None                          | Numeric App Store app ID; when set, notifications for other apps are ignored.                                                                                                                                                        |
| `GOOGLE_PLAY_PACKAGE_NAME`          | App API: Google store | None                          | Android package name. Set together with the service account.                                                                                                                                                                         |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`  | App API: Google store | None                          | Service account key JSON (one line) with Play Console access; server secret, never logged.                                                                                                                                           |
| `GOOGLE_PLAY_RTDN_AUDIENCE`         |           App API: No | None                          | Pub/Sub push endpoint URL (OIDC audience) for Google refund notifications. Set together with the next value.                                                                                                                         |
| `GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT`  |           App API: No | None                          | Service account email the push subscription uses to sign its OIDC token.                                                                                                                                                             |
| `AI_SERVICE_TOKEN`                  | Both APIs: Production | None                          | Shared server-to-server bearer secret, at least 32 characters. Set the same value in both deployments; never expose to Expo.                                                                                                         |
| `CRON_SECRET`                       |   App API: Optional   | None                          | Optional bearer secret for manually scheduled worker calls. Expo-driven preparation polling does not require Cron or this variable.                                                                                                 |
| `EXPO_ACCESS_TOKEN`                 |   App API: Optional   | None                          | Only needed when Enhanced Security for push notifications is turned on in the Expo account. Ready pushes are sent through the free Expo Push Service.                                                                                |
| `AI_QUESTION_API_URL`               |           App API: No | `http://127.0.0.1:3002`       | AI Question API base URL used by the App API worker.                                                                                                                                                                                 |
| `AI_QUESTION_API_TIMEOUT_MS`        |           App API: No | `120000`                      | App-to-AI request deadline in milliseconds, integer 1000–160000.                                                                                                                                                                     |
| `QUESTION_GENERATION_JOB_TTL_HOURS` |           App API: No | `24`                          | Lifetime for queued generation jobs, integer 1–168. Expired and stale jobs fail instead of retrying to avoid duplicate provider charges.                                                                                             |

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

Recommendations reuse visible, previously unseen questions when possible. The App
API reuses previously classified tags for the same user's identical request
settings, avoiding another classification call. It also excludes exact and highly
similar question text from the user's history,
including generated, recommended, attempted, and alarm-session questions. Before
generation it sends up to 50 recent questions for the same prompt (up to 300
characters each) to the AI service for local comparison, but only five to the
generator. Exact and highly similar repeats among those are rejected before the
two reviews, within the existing generation attempt and token limits.
The App API checks the final result against the full user history under a
per-user lock; a duplicate fails the job and follows the normal preparation refund
flow. This local text comparison does not guarantee detection of paraphrases or
semantic duplicates. Different users' private questions are never used as history
or recommendation candidates.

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

### Feature switches (social login, email verification, purchases)

All three are **off by default** and are switched on by editing `apps/app-api/.env` and
restarting the App API; no code change is needed. The public, unauthenticated
`GET /v1/features` reports the resulting state (never secrets) and the Expo app reads
it to decide what to show; if the endpoint is unreachable the app treats everything as off.

| Feature            | Off (default)                                                                                                | Development                                                                                          | Real                                                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Social login       | `SOCIAL_AUTH_MODE=disabled`: no social buttons, social routes are not registered                             | `mock`: the login screen shows "개발용 … 로그인" buttons using the fixed `development-*` credentials | `live` + `APPLE_CLIENT_IDS`, `GOOGLE_CLIENT_IDS`, `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET` (use `SOCIAL_AUTH_PROVIDERS` to enable only some) |
| Email verification | `EMAIL_DELIVERY_MODE=disabled`: the app blocks registration because mail cannot be sent                     | `mock`: the six-digit code is printed to the server console as `[mock-email] … code=…`               | `smtp` + `SMTP_USER` + `SMTP_PASSWORD`                                                                                           |
| Purchases          | `STORE_PURCHASE_MODE=disabled`: current behavior; `MOCK_COIN_PURCHASES=enabled` enables local test credits (loopback DB) or allowlisted production test accounts | `sandbox` + `APPLE_IAP_BUNDLE_ID` and/or the Google Play settings                                    | `live` + the same store settings                                                                                                             |

`GET /v1/features` returns `socialAuth.{mode, providers, naverClientId}`,
`emailVerification.{enabled, codeLength, resendCooldownSeconds, codeTtlSeconds, maxAttempts}`
and `purchases.{mode, stores}` (`mode` is `disabled`, `mock`, `sandbox` or `live`; a store
mode takes precedence over `MOCK_COIN_PURCHASES`; `stores` tells which of iOS/Android are configured).

**Email verification.** When delivery is enabled and a user signs up with an email, the
app signs in, asks the server to send a numeric code, and opens the code screen
(`POST /v1/auth/email/resend`, authenticated; 60 s resend cooldown, 429 `RESEND_COOLDOWN`).
The user submits it to `POST /v1/auth/email/verify-code` (`{ "code": "123456" }`). The code
is valid for 10 minutes, stored only as a user-bound SHA-256 hash in `email_tokens`, is
single-use, and a user gets 5 wrong attempts per 10 minutes (429 `TOO_MANY_CODE_ATTEMPTS`);
an invalid or expired code returns 400 `INVALID_EMAIL_CODE`. `GET /v1/auth/email/status`
returns `{ email, verified, deliveryAvailable }`. **An unverified account can still log in
and use the app**; verification only gates password reset by email (reset requires a
verified email) and can be completed later from the profile screen. The legacy link-token
endpoint `POST /v1/auth/email/verify` still works; each verification message carries both.
With delivery disabled the app blocks signup and `/auth/email/resend` returns 503.
The signup API creates an account but does not itself send mail; clients must sign in
and call the resend endpoint.

**Social login (Expo).** Set `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` and
`EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` (public OAuth client IDs; they must also appear in
the server's `GOOGLE_CLIENT_IDS`). Naver's client ID comes from `GET /v1/features`; Naver
only accepts https callbacks, so register `https://<api-host>/v1/auth/social/naver/callback`
as its callback URL — the server relays `code`/`state` to the app scheme
`learningalarmapp://naver-auth`. Apple needs no extra client setting (the bundle ID must be in
`APPLE_CLIENT_IDS`). Google's iOS client requires its reversed client ID as an additional URL
scheme in the native build (and the Android client the package-name scheme); this must be
added in the app config once the credentials exist, followed by a development-build rebuild.

### Store purchases (App Store / Google Play, verified directly by the server)

No third-party purchase service is used. The Expo app buys a consumable through the
store (`expo-iap`) and sends the proof to the server, which verifies it with the store and
credits coins exactly once.

1. `GET /v1/store-coin-products` (authenticated; 503 while `STORE_PURCHASE_MODE=disabled`)
   lists active catalog products with their Apple and Google product IDs, without prices —
   the app shows the store's own localized price.
2. The app starts the purchase tagging the account: iOS `appAccountToken` = the server user
   ID (a UUID), Android `obfuscatedAccountId` = the server user ID. The server rejects
   transactions whose tag does not match the signed-in user (403 `STORE_ACCOUNT_MISMATCH`).
3. `POST /v1/payments/store` with `{ requestId, platform: "ios" | "android", productId,
transaction }`, where `productId` is the store product ID and `transaction` is the
   StoreKit 2 signed transaction JWS (iOS) or the Google `purchaseToken` (Android).
    - **Apple** is verified offline with `node:crypto`: ES256 signature of the `x5c` leaf, chain
      to the pinned Apple Root CA - G3, Apple's marker OIDs, certificate validity at signing
      time, bundle ID, product ID, `Consumable` type and revocation date. `Xcode` and local
      StoreKit environments are rejected.
    - **Google** is verified with the Play Developer API `purchases.products.get` through the
      service account (token cached), checking the purchase state (pending → 409
      `PURCHASE_PENDING`, canceled → 409 `PURCHASE_NOT_VALID`), order ID and purchase type
      (license-tester purchases count as sandbox; promo/rewarded purchases are rejected). After
      crediting, the server consumes the purchase (`finalized: true`); the app also finishes it
      and ignores an "already consumed" error.
    - The environment must match the mode (`sandbox` → Apple Sandbox / Google test purchase,
      `live` → production only; otherwise 409 `STORE_ENVIRONMENT_MISMATCH`).
4. Crediting is one database transaction keyed by the store transaction ID (Apple
   `transactionId`, Google `orderId`) under provider `store:<SANDBOX|PRODUCTION>:<APP_STORE|PLAY_STORE>`:
   a replay returns the earlier result (`replayed: true`), the same transaction with another
   account or product is 409 `STORE_TRANSACTION_CONFLICT`, an unknown product is 404
   `STORE_PRODUCT_UNKNOWN`, and the 1,000,000,000 balance cap (409 `COIN_BALANCE_LIMIT`)
   rejects the purchase without recording it, so the transaction stays unfinished in the
   store. Only quantity-1 purchases are accepted. `requestId` is echoed for correlation.
5. The app finishes the store transaction only after the server confirmed the credit, and on
   opening the charge screen re-sends unfinished transactions (idempotent).

**Refunds and revocations.**

- Apple: set the App Store Server Notifications V2 URL to
  `https://<api-host>/v1/store-notifications/apple`. The `signedPayload` and the nested
  transaction are verified like a purchase JWS; `REFUND`, `REVOKE` and `REFUND_REVERSED` feed the
  refund flow, other types are recorded as ignored.
- Google: create a Pub/Sub push subscription on the Play real-time developer notification
  topic that targets `https://<api-host>/v1/store-notifications/google` with OIDC
  authentication (service account = `GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT`, audience =
  `GOOGLE_PLAY_RTDN_AUDIENCE`). Voided one-time purchases are treated as refunds; partial
  (quantity-based) refunds and other types are recorded for review/ignored. Without the
  RTDN settings the route is not registered and Google refunds must be handled manually.
- A refund is a full refund of the single-unit purchase: coins are recovered automatically
  when the balance covers them, otherwise a pending review is created for an administrator
  (`GET /v1/admin/refunds`, `POST /v1/admin/refunds/{id}` with a bounded amount and reason,
  audited). A refund reversal restores recovered coins. A refund seen before the purchase
  blocks the later credit. Notifications for the wrong environment, bundle or package are
  recorded as `ignored`. Notification IDs are deduplicated; the same ID with different data is
  409 `STORE_EVENT_CONFLICT`. General event-review and replay tooling is not implemented, so
  inspect `store_events` rows with status `review`.

**Store-side setup the developer must do.**

- _App Store Connect:_ accept the Paid Apps agreement and banking/tax info; create the app
  with the bundle ID in `APPLE_IAP_BUNDLE_ID`; create three **consumable** in-app purchases;
  set the Server Notifications V2 URL (Production and Sandbox) to the endpoint above;
  enable the In-App Purchase capability (the `expo-iap` config plugin is already in `app.json`).
  Test with a Sandbox Apple account or TestFlight, using `STORE_PURCHASE_MODE=sandbox`.
- _Google Play Console:_ upload a build to a testing track with the package name in
  `GOOGLE_PLAY_PACKAGE_NAME`; create three managed (one-time) in-app products; create a
  service account in Google Cloud, enable the Google Play Android Developer API, invite the
  service account in Play Console (Users and permissions) with financial-data and order
  management permissions, and put its JSON key in `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`; add
  license testers; for refunds set up the RTDN Pub/Sub topic and push subscription above.
- _Catalog:_ an administrator registers each product with `PUT /v1/admin/coin-products/{code}`
  using the exact Apple and Google product IDs (amounts 100, 500, 1000). No products are
  seeded.

Production purchases must not be enabled until the real-store paths below are verified.
Real App Store / Google Play calls, real devices and a deployed PostgreSQL have **not**
been exercised; the verifiers are covered only by locally signed JWS chains and fake Google
HTTP responses.

`GET /v1/store-coin-products` returns active, current database product metadata
without prices. The old
`/coin-products` and `/v1/coin-products` still return legacy placeholder products and
prices for compatibility; do not use them to sell products. No products are seeded
automatically. An authenticated administrator can create product versions using
`PUT /v1/admin/coin-products/{code}` with the product metadata, per-store IDs, active
flag, display order and an audit reason; the allowed amounts are 100, 500 and 1000
respectively. `GET /v1/admin/coin-products` lists version history. Admin role assignment
must be performed through a controlled database operation, never a public signup API.

Ledger writes and duplicate handling are exercised against embedded PostgreSQL in
tests, not against Neon or multiple PostgreSQL connections.

### Expo integration guide (implemented; unverified on devices)

The app uses Expo SDK 58 and React Native 0.88. The installed native packages are
`expo-apple-authentication` ~58.0.3, `expo-auth-session` ~58.0.20 and `expo-iap` 6.x
(store purchases; chosen over `react-native-iap` because it is an Expo module with a
config plugin and needs no extra native peer such as `react-native-nitro-modules`). Apple
Sign In capability and the `expo-iap` config plugin are enabled in `app.json`. The existing EAS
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
4. Store purchases need no `EXPO_PUBLIC_*` keys: create the store products and the
   server settings described in "Store purchases". Purchases require a development or
   production build; the native module is loaded lazily so Expo Go and web only show an
   explanatory message.
5. The charge screen (sandbox/live) lists `/v1/store-coin-products`, shows the
   store-provided localized price (never the legacy fixed-price endpoint), tags the purchase
   with the server user ID and sends the Apple JWS / Google purchaseToken to
   `POST /v1/payments/store` with a requestId derived from the transaction.
6. The store transaction is finished (consumed/acknowledged) only after the server confirmed
   the credit. Unfinished transactions are re-sent when the screen opens (idempotent).
   Cancellation produces no error message; pending approvals are reported and are picked up
   by the next recovery. Subscriptions are not supported.

The login and charge screens implement these steps (see "Feature switches" above); none of
them has been exercised against real providers or on a device. The legacy charge screen can
issue fictitious credits when `MOCK_COIN_PURCHASES=enabled`. In production, set
`MOCK_COIN_PURCHASE_USER_IDS` to a comma-separated allowlist of test account UUIDs; product
listing and crediting are both checked server-side, and non-allowlisted users cannot redeem
mock credits. Keep `STORE_PURCHASE_MODE=disabled` while this is enabled. Restart App API
after changing the settings. No Apple, Google, Naver, App Store or Play sandbox credentials
were configured or tested here.

References: [Expo Apple authentication](https://docs.expo.dev/versions/latest/sdk/apple-authentication/),
[Expo OAuth](https://docs.expo.dev/guides/authentication/),
[Expo Google authentication](https://docs.expo.dev/guides/google-authentication/),
[expo-iap](https://hyochan.github.io/expo-iap/),
[App Store Server Notifications](https://developer.apple.com/documentation/appstoreservernotifications),
and [Google Play Developer API purchases.products](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.products).

### Social authentication

For isolated local development only, `SOCIAL_AUTH_MODE=mock` enables fixed test
credentials `development-apple`, `development-google`, and `development-naver`.
Never expose a mock-enabled server to untrusted users. The default is disabled.
Live mode requires the settings of every provider listed in `SOCIAL_AUTH_PROVIDERS`
(all three when unset); real provider configuration and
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

Authenticated users may request a six-digit verification code with
`POST /v1/auth/email/resend` and submit it to `POST /v1/auth/email/verify-code`
(see "Feature switches"); the older one-time link token is still accepted by
`POST /v1/auth/email/verify`.
`POST /v1/auth/password/reset/request` accepts an email and returns the same 202 for
known and unknown addresses; only verified email accounts with a password are eligible.
The app completes a reset with the emailed six-digit code through
`POST /v1/auth/password/reset/verify-code` (`email`, `code`, `newPassword`). `POST /v1/auth/password/reset` still
accepts the older one-time token. Signed-in users can use `POST /v1/auth/password/change`. Password changes and resets revoke all sessions.
Email/password login does not require verified email.

The in-memory mock email provider is for isolated development and tests only and
has no mailbox endpoint; tests can inspect its messages through dependency injection,
and `EMAIL_DELIVERY_MODE=mock` prints codes to the server console.
Production rejects mock mode. Use `EMAIL_DELIVERY_MODE=smtp` for real delivery; with
delivery disabled the API returns 503 when email delivery is needed. Email tokens
are stored hashed, expire, and are single-use; real PostgreSQL behavior has not been
tested in this workspace.

### Inbox messages

`GET /v1/messages` returns the signed-in user's individual messages (newest first,
`limit`/`skip` like notices). The app's settings inbox shows them together with
notices and coin transactions. Operators send a message with SQL after applying
migration `0012_user_messages`:

```sql
INSERT INTO user_messages (user_id, title, content)
VALUES ('<user uuid>', '코인 보상 안내', '이벤트 보상으로 코인 100개가 지급되었습니다.');
```

Set `deleted_at = now()` to hide a message.

### Ready push notifications

When `POST /v1/question-preparations` leaves a preparation pending, the App API keeps
generating after the response with Vercel `waitUntil` (a plain background promise on
local runs), so a question is ready even if the app is closed. The first request that
sees the preparation become ready sets `question_preparations.ready_notified_at` and
sends one push to every device of the user through the Expo Push Service; app polling
afterwards does not push again. Devices register with `PUT /v1/push-tokens`
(`{ token, platform, locale }`) and unregister with `DELETE /v1/push-tokens` before
logout or when notifications are turned off. Tokens Expo reports as
`DeviceNotRegistered` are deleted. Background work shares the function's maximum
duration (300 seconds by default on Hobby), which is above `AI_JOB_TIMEOUT_MS`.
A preparation scheduled for some time before the alarm still starts only when the app
sends its request, so a closed app at that moment does not start one.

Push delivery needs push credentials in the EAS project: FCM V1 credentials for
Android (`eas credentials`, plus `android.googleServicesFile` in `app.json`) and an
APNs key for iOS. Expo Go cannot receive these pushes; use a development build.

## Vercel deployment

Create two Vercel projects from the repository and set their Root Directory to
`apps/app-api` and `apps/ai-question-api` respectively. Vercel detects each Fastify
application from `src/server.ts`; do not add `src/server.ts` to `functions`, which only
matches deployed function files. Set each project's **Function Max Duration** to 180
seconds in Vercel Settings > Functions, if supported by the plan.
Each API also serves its OpenAPI 3.0 document at `/openapi.json`, which can be imported
into Swagger UI or other OpenAPI tooling.
While a preparation is pending, Expo polls
`GET /v1/question-preparations/{localAlarmId}`. The authenticated request claims and
processes only that preparation's queued job, then returns the generated question;
Expo stops polling once it receives `ready`. The creating request also keeps generating
after its response with `waitUntil`, then sends a ready push. No Vercel Cron configuration is needed.

Configure App API environment variables per environment:

- `DATABASE_URL`: Neon pooled PostgreSQL URL (`sslmode=require`).
- Apply checked-in Drizzle migrations against the target database before directing
  traffic; migrations are not run from serverless function startup.
- `AI_QUESTION_API_URL`: deployed AI Question API origin.
- `AI_SERVICE_TOKEN`: the same random secret configured on the AI Question API.
- `CRON_SECRET`: optional; only needed if an external/manual worker trigger uses the GET route.
- `NODE_ENV=production`.

Configure AI Question API environment variables per environment:

- `AI_SERVICE_TOKEN`: same secret as App API.
- `AI_PROVIDER_MODE=live`.
- `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, and `GOOGLE_AI_API_KEY`.
- `NODE_ENV=production`.

Keep the AI job deadline (`AI_JOB_TIMEOUT_MS`, default 100 seconds) and App-to-AI
deadline (`AI_QUESTION_API_TIMEOUT_MS`, default 120 seconds) below the configured
function maximum. Vercel Hobby Fluid Functions allow up to 300 seconds by default;
Expo's authenticated preparation polling drives queued generation without Cron.
Preview deployments should use separate Neon branches and provider credentials.
For higher throughput, replace request-driven processing with a managed queue while
retaining the PostgreSQL claim/lease flow. No Vercel project has been linked or
deployed from this workspace.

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
status polling. For paid alarm preparations, each authenticated status poll claims only
that preparation's queued job with `FOR UPDATE SKIP LOCKED`, calls the AI API with the
shared server token, validates the response again, and stores the question and job
success atomically. The response includes the question as soon as it is ready, and the
Expo client stops polling. This request-driven worker does not need Vercel Cron; one
poll can remain open while generation runs (up to `AI_JOB_TIMEOUT_MS`, 100 seconds by
default). The internal worker endpoint remains available for manual/local processing.
Local development can also set `LOCAL_QUESTION_WORKER=enabled` after configuring the
same `AI_SERVICE_TOKEN` on both servers. Uncertain AI failures become terminal instead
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
