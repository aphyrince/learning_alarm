import type { IncomingMessage, ServerResponse } from 'node:http';
import Fastify from 'fastify';
import { buildApp } from './application.js';
import {
    enabledSocialProviders,
    loadConfig,
    parseMockPurchaseUserIds,
} from './config/env.js';
import { buildFeatureConfig } from './modules/config/features.js';
import { createDatabase } from './db/client.js';
import { createAuthRepository } from './modules/auth/repository.js';
import { createAuthService } from './modules/auth/service.js';
import { createSocialRepository } from './modules/auth/social-repository.js';
import { createSocialService } from './modules/auth/social-service.js';
import {
    createDisabledSocialProvider,
    createMockSocialProvider,
    type SocialIdentity,
} from './modules/auth/social-provider.js';
import { createAppleProvider } from './modules/auth/apple-provider.js';
import { createGoogleProvider } from './modules/auth/google-provider.js';
import { createNaverProvider } from './modules/auth/naver-provider.js';
import { createEmailRepository } from './modules/auth/email-repository.js';
import { createEmailService } from './modules/auth/email-service.js';
import {
    createMockEmailProvider,
    createSmtpEmailProvider,
} from './modules/auth/email-provider.js';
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
import { createStorePurchase } from './modules/payments/store-setup.js';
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
import { createMessageRepository, createMessageService } from './modules/messages/messages.js';
import {
    createExpoPushSender,
    createPushRepository,
    createPushService,
} from './modules/push/push.js';
import { waitUntil } from '@vercel/functions';
console.log('[boot] module loaded');
const isVercel = Boolean(process.env.VERCEL);

// 응답을 보낸 뒤에도 작업을 이어간다. Vercel은 waitUntil로 함수가 끝나지 않게 붙잡고,
// 함수 최대 실행 시간이 지나면 작업도 끊긴다. 로컬에서는 그냥 이어서 실행한다.
function runInBackground(task: () => Promise<unknown>) {
    const promise = task().catch((error: unknown) => {
        console.error('[background] task failed', error);
    });
    if (isVercel) waitUntil(promise);
}

function createServer() {
    const config = loadConfig();
    const database = createDatabase(config);
    const authRepository = createAuthRepository(database.db);
    const authService = createAuthService(authRepository);
    const socialRepository = createSocialRepository(database.db);
    const emailService = createEmailService({
        repository: createEmailRepository(database.db),
        authRepository,
        ...(config.EMAIL_DELIVERY_MODE === 'mock'
            ? {
                  provider: createMockEmailProvider(config.NODE_ENV, (message) => {
                      // Development-only capture; the production guard above forbids mock mode.
                      console.info(
                          `[mock-email] to=${message.to} purpose=${message.purpose} ${
                              message.code === undefined
                                  ? `token=${message.token}`
                                  : `code=${message.code}`
                          }`,
                      );
                  }),
              }
            : config.EMAIL_DELIVERY_MODE === 'smtp' && config.SMTP_USER && config.SMTP_PASSWORD
              ? {
                    provider: createSmtpEmailProvider({
                        host: config.SMTP_HOST,
                        port: config.SMTP_PORT,
                        user: config.SMTP_USER,
                        password: config.SMTP_PASSWORD,
                        from: config.EMAIL_FROM ?? config.SMTP_USER,
                    }),
                }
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
    const socialProviderFlags = enabledSocialProviders(config.SOCIAL_AUTH_PROVIDERS);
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
        const ids = (list: string) => list.split(',').map((id) => id.trim());
        const disabled = createDisabledSocialProvider();
        if (
            (socialProviderFlags.apple && !APPLE_CLIENT_IDS) ||
            (socialProviderFlags.google && !GOOGLE_CLIENT_IDS) ||
            (socialProviderFlags.naver && (!NAVER_CLIENT_ID || !NAVER_CLIENT_SECRET))
        ) {
            throw new Error('Social authentication configuration is incomplete.');
        }
        socialService = createSocialService({
            repository: socialRepository,
            authRepository,
            authService,
            providers: {
                apple:
                    socialProviderFlags.apple && APPLE_CLIENT_IDS
                        ? createAppleProvider(ids(APPLE_CLIENT_IDS))
                        : disabled,
                google:
                    socialProviderFlags.google && GOOGLE_CLIENT_IDS
                        ? createGoogleProvider(ids(GOOGLE_CLIENT_IDS))
                        : disabled,
                naver:
                    socialProviderFlags.naver && NAVER_CLIENT_ID && NAVER_CLIENT_SECRET
                        ? createNaverProvider({
                              clientId: NAVER_CLIENT_ID,
                              clientSecret: NAVER_CLIENT_SECRET,
                          })
                        : disabled,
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
    const storePurchase = createStorePurchase(config, database.db);
    const pushService = createPushService(
        createPushRepository(database.db),
        createExpoPushSender(
            config.EXPO_ACCESS_TOKEN === undefined ? {} : { accessToken: config.EXPO_ACCESS_TOKEN },
        ),
    );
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
    const app = buildApp(
        {
            logLevel: config.LOG_LEVEL,
            databaseCheck: database.checkConnection,
            authService,
            ...(socialService === undefined ? {} : { socialService }),
            featureConfig: buildFeatureConfig({
                socialAuthMode: config.SOCIAL_AUTH_MODE,
                socialProviders: socialProviderFlags,
                naverClientId: config.NAVER_CLIENT_ID,
                emailDeliveryEnabled: config.EMAIL_DELIVERY_MODE !== 'disabled',
                storeMode: config.STORE_PURCHASE_MODE,
                stores: storePurchase?.stores ?? { ios: false, android: false },
                mockCoinPurchases: config.MOCK_COIN_PURCHASES === 'enabled',
            }),
            ...(storePurchase === undefined ? {} : { storePurchase: storePurchase.storePurchase }),
            emailService,
            userService: createUserService(userRepository),
            noticeService: createNoticeService(createNoticeRepository(database.db)),
            messageService: createMessageService(createMessageRepository(database.db)),
            pushService,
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
                parseMockPurchaseUserIds(config.MOCK_COIN_PURCHASE_USER_IDS),
            ),
            productService: createProductService(
                createProductRepository(database.db),
                config.STORE_PURCHASE_MODE !== 'disabled',
            ),
            refundAdminService: createRefundAdminService(createRefundAdminRepository(database.db)),
            productAdminService: createProductAdminService(
                createProductAdminRepository(database.db),
            ),
            questionPriceService: createQuestionPriceService(
                createQuestionPriceRepository(database.db),
            ),
            preparationService: createPreparationService(
                createPreparationPayments(database.db),
                recommendationService,
                {
                    processQueuedJob: generationJobService.processJob,
                    runInBackground,
                    onReady: pushService.notifyPreparationReady,
                },
            ),
            generationJobService,
            recommendationService,
            ...(config.AI_SERVICE_TOKEN === undefined
                ? {}
                : { serviceToken: config.AI_SERVICE_TOKEN }),
            ...(config.CRON_SECRET === undefined ? {} : { cronSecret: config.CRON_SECRET }),
        },
        Fastify,
    );
    app.addHook('onClose', async () => {
        await database.pool.end();
    });

    return { app, config, database, generationJobService };
}

async function start() {
    const { app, config, database, generationJobService } = createServer();
    let stopLocalWorker: (() => Promise<void>) | undefined;
    app.addHook('onClose', async () => {
        await stopLocalWorker?.();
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

// Vercel runs the exported Fastify instance itself; a listening server is only for local runs.
// const vercelApp = isVercel ? createServer().app : undefined;
// export default vercelApp;

// if (!isVercel) {
//     start().catch((error: unknown) => {
//         const message = error instanceof Error ? error.message : 'Unknown startup error';
//         console.error(message);
//         process.exitCode = 1;
//     });
// }

// Vercel calls this handler per request. The app is built once and reused while the instance is warm.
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
