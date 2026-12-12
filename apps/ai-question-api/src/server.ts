import Fastify from 'fastify';
import { buildApp } from './application.js';
import { loadConfig } from './config/env.js';
import { createQuestionGenerationService } from './modules/generation/create-service.js';
import { createRecommendationAnalysisService } from './modules/generation/recommendation.js';

function createServer() {
    const config = loadConfig();
    const app = buildApp({
        logLevel: config.LOG_LEVEL,
        ...(config.AI_SERVICE_TOKEN === undefined ? {} : { serviceToken: config.AI_SERVICE_TOKEN }),
        recommendationService: createRecommendationAnalysisService(config),
        generationService: createQuestionGenerationService(config, (event) => {
            app.log.info({ diagnostic: event }, 'Question generation diagnostic');
        }),
    }, Fastify);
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

// Vercel runs the exported Fastify instance itself; a listening server is only for local runs.
const isVercel = Boolean(process.env.VERCEL);
const vercelApp = isVercel ? createServer().app : undefined;
export default vercelApp;

if (!isVercel) {
    start().catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'Unknown startup error';
        console.error(message);
        process.exitCode = 1;
    });
}