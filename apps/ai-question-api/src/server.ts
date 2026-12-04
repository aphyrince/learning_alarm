import { buildApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createQuestionGenerationService } from './modules/generation/create-service.js';
import { createRecommendationAnalysisService } from './modules/generation/recommendation.js';

async function start() {
    const config = loadConfig();
    const app = buildApp({
        logLevel: config.LOG_LEVEL,
        ...(config.AI_SERVICE_TOKEN === undefined
            ? {}
            : { serviceToken: config.AI_SERVICE_TOKEN }),
        recommendationService: createRecommendationAnalysisService(config),
        generationService: createQuestionGenerationService(config, (event) => {
            app.log.info({ diagnostic: event }, 'Question generation diagnostic');
        }),
    });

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

start().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown startup error';
    console.error(message);
    process.exitCode = 1;
});
