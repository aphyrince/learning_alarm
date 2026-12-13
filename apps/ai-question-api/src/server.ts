import type { IncomingMessage, ServerResponse } from 'node:http';
import Fastify from 'fastify';
import { buildApp } from './application.js';
import { loadConfig } from './config/env.js';
import { createQuestionGenerationService } from './modules/generation/create-service.js';
import { createRecommendationAnalysisService } from './modules/generation/recommendation.js';

function createServer() {
    const config = loadConfig();
    const app = buildApp(
        {
            logLevel: config.LOG_LEVEL,
            ...(config.AI_SERVICE_TOKEN === undefined
                ? {}
                : { serviceToken: config.AI_SERVICE_TOKEN }),
            recommendationService: createRecommendationAnalysisService(config),
            generationService: createQuestionGenerationService(config, (event) => {
                app.log.info({ diagnostic: event }, 'Question generation diagnostic');
            }),
        },
        Fastify,
    );
    return { app, config };
}

async function start() {
    const { app, config } = createServer();

    try {
        await app.listen({ host: config.HOST, port: config.PORT });
    } catch (error) {
        app.log.error(
            { errorType: error instanceof Error ? error.name : 'UnknownError' },
            'Failed to start AI Question API.',
        );
        await app.close();
        process.exitCode = 1;
    }
}

const isVercel = Boolean(process.env.VERCEL);

type ServerApp = ReturnType<typeof createServer>['app'];

// Vercel calls this handler per request. The app is built once and reused while the instance is warm.
let appPromise: Promise<{ app: ServerApp }> | undefined;

function getApp() {
    appPromise ??= (async () => {
        const { app } = createServer();
        await app.ready();
        // Wrapped in an object: a Fastify instance is thenable, so returning it directly would be unwrapped.
        return { app };
    })();
    return appPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
    try {
        const { app } = await getApp();
        app.server.emit('request', req, res);
    } catch (error) {
        appPromise = undefined; // do not cache a failed startup
        console.error('[boot-failure]', error);
        res.statusCode = 500;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ error: 'Server failed to start.' }));
    }
}

// A listening server is only for local runs.
if (!isVercel) {
    start().catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'Unknown startup error';
        console.error(message);
        process.exitCode = 1;
    });
}
