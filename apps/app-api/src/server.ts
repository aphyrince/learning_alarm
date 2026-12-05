import { buildApp } from './app.js';
import { loadConfig } from './config/env.js';
import { createDatabase } from './db/client.js';
import { createAuthRepository } from './modules/auth/repository.js';
import { createAuthService } from './modules/auth/service.js';
import { createSocialRepository } from './modules/auth/social-repository.js';
import { createSocialService } from './modules/auth/social-service.js';
import { createMockSocialProvider, type SocialIdentity } from './modules/auth/social-provider.js';
import { createAppleProvider } from './modules/auth/apple-provider.js';
import { createGoogleProvider } from './modules/auth/google-provider.js';
import { createNaverProvider } from './modules/auth/naver-provider.js';
import { createEmailRepository } from './modules/auth/email-repository.js';
import { createEmailService } from './modules/auth/email-service.js';
import { createMockEmailProvider } from './modules/auth/email-provider.js';
import { createUserRepository } from './modules/users/repository.js';
import { createUserService } from './modules/users/service.js';
import { createAlarmRepository } from './modules/alarms/repository.js';
import { createAlarmService } from './modules/alarms/service.js';
import { createQuestionRepository } from './modules/questions/repository.js';
import { createQuestionService } from './modules/questions/service.js';
import { createCoinRepository } from './modules/coins/repository.js';
import { createCoinService } from './modules/coins/service.js';
import { createAiQuestionClient } from './modules/generation-jobs/ai-client.js';
import { createGenerationJobRepository } from './modules/generation-jobs/repository.js';
import { createGenerationJobService } from './modules/generation-jobs/service.js';
import { startLocalWorker } from './modules/generation-jobs/local-worker.js';
import { createRevenueCatRepository } from './modules/payments/repository.js';
import { createRevenueCatService } from './modules/payments/service.js';
import { createProductRepository, createProductService } from './modules/payments/products.js';
import {
    createRefundAdminRepository,
    createRefundAdminService,
} from './modules/payments/refund-admin.js';
import {
    createProductAdminRepository,
    createProductAdminService,
} from './modules/payments/product-admin.js';
import { createRecommendationAiClient } from './modules/recommendations/ai-client.js';
import { createRecommendationRepository } from './modules/recommendations/repository.js';
import { createRecommendationService } from './modules/recommendations/service.js';
import {
    createQuestionPriceRepository,
    createQuestionPriceService,
} from './modules/recommendations/price-admin.js';
import { createPreparationPayments } from './modules/recommendations/preparation-payments.js';
import { createPreparationService } from './modules/recommendations/preparations.js';
import { createNoticeRepository, createNoticeService } from './modules/notices/notices.js';

async function start() {
    const config = loadConfig();
    const database = createDatabase(config);
    const authRepository = createAuthRepository(database.db);
    const authService = createAuthService(authRepository);
    const socialRepository = createSocialRepository(database.db);
    const emailService = createEmailService({
        repository: createEmailRepository(database.db),
        authRepository,
        ...(config.EMAIL_DELIVERY_MODE === 'mock'
            ? { provider: createMockEmailProvider(config.NODE_ENV) }
            : {}),
    });
    const mockIdentities = new Map<string, SocialIdentity>([
        [
            'development-apple',
            { provider: 'apple', providerAccountId: 'development-apple', emailVerified: false },
        ],
        [
            'development-google',
            { provider: 'google', providerAccountId: 'development-google', emailVerified: false },
        ],
        [
            'development-naver',
            { provider: 'naver', providerAccountId: 'development-naver', emailVerified: false },
        ],
    ]);
    let socialService: ReturnType<typeof createSocialService> | undefined;
    if (config.SOCIAL_AUTH_MODE === 'mock') {
        const mock = createMockSocialProvider(config.NODE_ENV, mockIdentities);
        socialService = createSocialService({
            repository: socialRepository,
            authRepository,
            authService,
            providers: { apple: mock, google: mock, naver: mock },
        });
    } else if (config.SOCIAL_AUTH_MODE === 'live') {
        const { APPLE_CLIENT_IDS, GOOGLE_CLIENT_IDS, NAVER_CLIENT_ID, NAVER_CLIENT_SECRET } =
            config;
        if (!APPLE_CLIENT_IDS || !GOOGLE_CLIENT_IDS || !NAVER_CLIENT_ID || !NAVER_CLIENT_SECRET) {
            throw new Error('Social authentication configuration is incomplete.');
        }
        socialService = createSocialService({
            repository: socialRepository,
            authRepository,
            authService,
            providers: {
                apple: createAppleProvider(APPLE_CLIENT_IDS.split(',').map((id) => id.trim())),
                google: createGoogleProvider(GOOGLE_CLIENT_IDS.split(',').map((id) => id.trim())),
                naver: createNaverProvider({
                    clientId: NAVER_CLIENT_ID,
                    clientSecret: NAVER_CLIENT_SECRET,
                }),
            },
        });
    }
    const userRepository = createUserRepository(database.db);
    const alarmRepository = createAlarmRepository(database.db);
    const questionRepository = createQuestionRepository(database.db);
    const coinRepository = createCoinRepository(database.db);
    const generationJobRepository = createGenerationJobRepository(database.db);
    const generationJobService = createGenerationJobService({
        repository: generationJobRepository,
        aiClient: createAiQuestionClient({
            baseUrl: config.AI_QUESTION_API_URL,
            ...(config.AI_SERVICE_TOKEN === undefined
                ? {}
                : { serviceToken: config.AI_SERVICE_TOKEN }),
            timeoutMs: config.AI_QUESTION_API_TIMEOUT_MS,
        }),
        jobTtlHours: config.QUESTION_GENERATION_JOB_TTL_HOURS,
    });
    let revenueCatWebhook:
        | { authorization: string; service: ReturnType<typeof createRevenueCatService> }
        | undefined;
    if (config.REVENUECAT_MODE === 'sandbox') {
        if (!config.REVENUECAT_WEBHOOK_AUTH || !config.REVENUECAT_APP_IDS) {
            throw new Error('RevenueCat sandbox configuration is incomplete.');
        }
        revenueCatWebhook = {
            authorization: config.REVENUECAT_WEBHOOK_AUTH,
            service: createRevenueCatService(
                createRevenueCatRepository(database.db),
                new Set(config.REVENUECAT_APP_IDS.split(',').map((id) => id.trim())),
            ),
        };
    }
    const recommendationRepository = createRecommendationRepository(database.db);
    const recommendationService = createRecommendationService({
        repository: recommendationRepository,
        aiClient: createRecommendationAiClient({
            baseUrl: config.AI_QUESTION_API_URL,
            ...(config.AI_SERVICE_TOKEN === undefined
                ? {}
                : { serviceToken: config.AI_SERVICE_TOKEN }),
            timeoutMs: config.AI_QUESTION_API_TIMEOUT_MS,
        }),
        jobTtlHours: config.QUESTION_GENERATION_JOB_TTL_HOURS,
    });
    const app = buildApp({
        logLevel: config.LOG_LEVEL,
        databaseCheck: database.checkConnection,
        authService,
        ...(socialService === undefined ? {} : { socialService }),
        ...(revenueCatWebhook === undefined ? {} : { revenueCatWebhook }),
        emailService,
        userService: createUserService(userRepository),
        noticeService: createNoticeService(createNoticeRepository(database.db)),
        alarmService: createAlarmService(alarmRepository),
        questionService: createQuestionService(
            questionRepository,
            undefined,
            config.QUESTION_CORRECT_REWARD_COINS,
        ),
        coinService: createCoinService(
            coinRepository,
            config.ALARM_PENALTY_COINS,
            config.MOCK_COIN_PURCHASES === 'enabled',
        ),
        productService: createProductService(
            createProductRepository(database.db),
            config.REVENUECAT_MODE === 'sandbox',
        ),
        refundAdminService: createRefundAdminService(createRefundAdminRepository(database.db)),
        productAdminService: createProductAdminService(createProductAdminRepository(database.db)),
        questionPriceService: createQuestionPriceService(
            createQuestionPriceRepository(database.db),
        ),
        preparationService: createPreparationService(
            createPreparationPayments(database.db),
            recommendationService,
        ),
        generationJobService,
        recommendationService,
        ...(config.AI_SERVICE_TOKEN === undefined ? {} : { serviceToken: config.AI_SERVICE_TOKEN }),
        ...(config.CRON_SECRET === undefined ? {} : { cronSecret: config.CRON_SECRET }),
    });
    let stopLocalWorker: (() => Promise<void>) | undefined;
    app.addHook('onClose', async () => {
        await stopLocalWorker?.();
        await database.pool.end();
    });

    try {
        await database.checkConnection();
        await app.listen({ host: config.HOST, port: config.PORT });
        if (config.LOCAL_QUESTION_WORKER === 'enabled') {
            stopLocalWorker = startLocalWorker(
                () => generationJobService.processNext(),
                (error) =>
                    app.log.error(
                        { errorType: error instanceof Error ? error.name : 'UnknownError' },
                        'Local question worker failed.',
                    ),
            );
        }
    } catch (error) {
        app.log.error(
            { errorType: error instanceof Error ? error.name : 'UnknownError' },
            'Failed to connect to PostgreSQL or start App API.',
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
