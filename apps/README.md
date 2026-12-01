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
npm run dev
npm test
```

Default local address: `http://127.0.0.1:3001`.

## AI Question API

```sh
cd apps/ai-question-api
npm install
Copy-Item .env.example .env
npm run dev
npm test
```

Default local address: `http://127.0.0.1:3002`.

Both servers currently provide `/health` and `/ready`. `/ready` will include
dependency checks when database/queue integrations are added in later phases.
No database, AI provider, or secret is required in Phase 1.

## Environment variables

| Variable | Required | Default | Description |
|---|---:|---|---|
| `NODE_ENV` | No | `development` | One of `development`, `test`, `production`. |
| `HOST` | No | `127.0.0.1` | Local bind interface. Change for the hosting runtime as appropriate. |
| `PORT` | No | App API `3001`; AI API `3002` | Listening port; integer from 1 to 65535. |
| `LOG_LEVEL` | No | `info` | Pino level: `fatal`, `error`, `warn`, `info`, `debug`, `trace`, or `silent`. |

Unknown variables are ignored by Phase 1 configuration. Later phases will add and
document validated database, queue, and AI-provider variables. Never put secrets in
Expo `EXPO_PUBLIC_*` variables or commit a local `.env` file.

## Phase 1 scope

This is only the Fastify/configuration foundation. The existing `fastify/` directory
remains the legacy MongoDB development server and is not imported or modified by these
applications. App routes, PostgreSQL, authentication, AI providers, and Vercel handlers
are intentionally deferred to their planned phases.
