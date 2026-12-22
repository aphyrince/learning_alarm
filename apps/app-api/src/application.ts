import Fastify, { type FastifyServerOptions } from 'fastify';
import { ZodError } from 'zod';
import { HttpError } from './lib/http-error.js';
import { authRoutes } from './modules/auth/routes.js';
import { socialAccountRoutes, socialPublicRoutes } from './modules/auth/social-routes.js';
import type { SocialService } from './modules/auth/social-service.js';
import { emailProtectedRoutes, emailPublicRoutes } from './modules/auth/email-routes.js';
import type { EmailService } from './modules/auth/email-service.js';
import { createAuthenticateHook } from './modules/auth/authenticate.js';
import type { AuthService } from './modules/auth/service.js';
import { userRoutes } from './modules/users/routes.js';
import type { UserService } from './modules/users/service.js';
import { alarmRoutes } from './modules/alarms/routes.js';
import type { AlarmService } from './modules/alarms/service.js';
import { questionRoutes } from './modules/questions/routes.js';
import type { QuestionService } from './modules/questions/service.js';
import { coinRoutes } from './modules/coins/routes.js';
import type { CoinService } from './modules/coins/service.js';
import { generationJobRoutes } from './modules/generation-jobs/routes.js';
import { generationWorkerRoutes } from './modules/generation-jobs/worker-routes.js';
import type { GenerationJobService } from './modules/generation-jobs/service.js';
import { openApiDocument } from './openapi.js';
import {
    storeNotificationRoutes,
    storePaymentRoutes,
} from './modules/payments/store-routes.js';
import type { StorePurchaseService } from './modules/payments/store-service.js';
import { productRoutes, type createProductService } from './modules/payments/products.js';
import {
    refundAdminRoutes,
    type createRefundAdminService,
} from './modules/payments/refund-admin.js';
import {
    productAdminRoutes,
    type createProductAdminService,
} from './modules/payments/product-admin.js';
import { recommendationRoutes } from './modules/recommendations/routes.js';
import type { RecommendationService } from './modules/recommendations/service.js';
import {
    questionPriceAdminRoutes,
    type createQuestionPriceService,
} from './modules/recommendations/price-admin.js';
import {
    preparationRoutes,
    type PreparationService,
} from './modules/recommendations/preparations.js';
import { noticeRoutes, type createNoticeService } from './modules/notices/notices.js';
import { messageRoutes, type createMessageService } from './modules/messages/messages.js';
import { pushRoutes, type PushService } from './modules/push/push.js';
import { featureRoutes, type FeatureConfig } from './modules/config/features.js';

interface BuildAppOptions {
    logger?: FastifyServerOptions['logger'];
    logLevel?: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
    databaseCheck?: () => Promise<void>;
    authService?: AuthService;
    socialService?: SocialService;
    emailService?: EmailService;
    userService?: UserService;
    alarmService?: AlarmService;
    questionService?: QuestionService;
    coinService?: CoinService;
    generationJobService?: GenerationJobService;
    recommendationService?: RecommendationService;
    questionPriceService?: ReturnType<typeof createQuestionPriceService>;
    preparationService?: PreparationService;
    noticeService?: ReturnType<typeof createNoticeService>;
    messageService?: ReturnType<typeof createMessageService>;
    pushService?: PushService;
    serviceToken?: string;
    cronSecret?: string;
    featureConfig?: FeatureConfig;
    storePurchase?: {
        service: StorePurchaseService;
        notifications: {
            apple: boolean;
            googlePush?: ((authorization: string | undefined) => Promise<void>) | undefined;
        };
    };
    productService?: ReturnType<typeof createProductService>;
    refundAdminService?: ReturnType<typeof createRefundAdminService>;
    productAdminService?: ReturnType<typeof createProductAdminService>;
}

const redactedLogger = {
    level: 'info',
    redact: {
        paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'req.headers["x-admin-token"]',
            'req.headers["x-service-token"]',
        ],
        censor: '[REDACTED]',
    },
};

export function buildApp(
    options: BuildAppOptions = {},
    fastifyFactory: typeof Fastify = Fastify,
) {
    const app = fastifyFactory({
        logger: options.logger ?? {
            ...redactedLogger,
            level: options.logLevel ?? 'info',
        },
        pluginTimeout: 15000,
    });

    app.setErrorHandler((error, request, reply) => {
        if (error instanceof ZodError) {
            return reply.code(400).send({
                error: {
                    code: 'INVALID_REQUEST',
                    message: 'Request validation failed.',
                    requestId: request.id,
                    details: error.issues.map((issue) => ({
                        path: issue.path.map(String),
                        code: issue.code,
                    })),
                },
            });
        }

        if (error instanceof HttpError) {
            return reply.code(error.statusCode).send({
                error: {
                    code: error.code,
                    message: error.message,
                    requestId: request.id,
                },
            });
        }

        const requestedStatusCode =
            error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number'
                ? error.statusCode
                : undefined;
        const statusCode =
            requestedStatusCode !== undefined &&
            requestedStatusCode >= 400 &&
            requestedStatusCode < 500
                ? requestedStatusCode
                : 500;

        if (statusCode === 500) {
            request.log.error({ err: error }, 'Unhandled request error');
        }

        const code = statusCode === 404 ? 'NOT_FOUND' : 'REQUEST_REJECTED';
        const message =
            statusCode === 404 ? 'Resource not found.' : 'Request could not be completed.';

        return reply.code(statusCode).send({
            error: {
                code,
                message,
                requestId: request.id,
            },
        });
    });

    app.setNotFoundHandler((request, reply) =>
        reply.code(404).send({
            error: {
                code: 'NOT_FOUND',
                message: 'Resource not found.',
                requestId: request.id,
            },
        }),
    );

    app.get('/openapi.json', async (_request, reply) =>
        reply.header('cache-control', 'public, max-age=300').send(openApiDocument),
    );
    app.get('/health', async () => ({ status: 'ok' }));
    app.get('/ready', async (request, reply) => {
        if (!options.databaseCheck) {
            return reply.code(503).send({ status: 'not_ready' });
        }

        try {
            await options.databaseCheck();
            return { status: 'ok' };
        } catch (error) {
            request.log.warn(
                { errorType: error instanceof Error ? error.name : 'UnknownError' },
                'Database readiness check failed',
            );
            return reply.code(503).send({ status: 'not_ready' });
        }
    });

    if (options.featureConfig) {
        app.register(featureRoutes, { prefix: '/v1', config: options.featureConfig });
    }
    if (options.authService) {
        app.register(authRoutes, {
            prefix: '/v1',
            service: options.authService,
            ...(options.emailService ? { emailService: options.emailService } : {}),
        });
        app.register(authRoutes, {
            service: options.authService,
            ...(options.emailService ? { emailService: options.emailService } : {}),
        });
    }
    if (options.socialService) {
        app.register(socialPublicRoutes, { prefix: '/v1', service: options.socialService });
    }
    if (options.emailService) {
        app.register(emailPublicRoutes, { prefix: '/v1', service: options.emailService });
    }
    if (options.storePurchase) {
        app.register(storeNotificationRoutes, {
            prefix: '/v1',
            service: options.storePurchase.service,
            ...options.storePurchase.notifications,
        });
    }

    if (options.authService && options.userService) {
        const authService = options.authService;
        const userService = options.userService;
        const socialService = options.socialService;
        const emailService = options.emailService;
        const alarmService = options.alarmService;
        const questionService = options.questionService;
        const coinService = options.coinService;
        const generationJobService = options.generationJobService;
        const recommendationService = options.recommendationService;
        const questionPriceService = options.questionPriceService;
        const preparationService = options.preparationService;
        const noticeService = options.noticeService;
        const messageService = options.messageService;
        const pushService = options.pushService;
        const productService = options.productService;
        const refundAdminService = options.refundAdminService;
        const productAdminService = options.productAdminService;
        app.register(async (protectedApp) => {
            protectedApp.decorateRequest('userId', null);
            protectedApp.decorateRequest('userRole', null);
            protectedApp.addHook('onRequest', createAuthenticateHook(authService));
            protectedApp.register(userRoutes, { prefix: '/v1', service: userService });
            protectedApp.register(userRoutes, { service: userService });
            if (noticeService) {
                protectedApp.register(noticeRoutes, { prefix: '/v1', service: noticeService });
                protectedApp.register(noticeRoutes, { service: noticeService });
            }
            if (messageService) {
                protectedApp.register(messageRoutes, { prefix: '/v1', service: messageService });
            }
            if (pushService) {
                protectedApp.register(pushRoutes, { prefix: '/v1', service: pushService });
            }
            if (socialService) {
                protectedApp.register(socialAccountRoutes, {
                    prefix: '/v1',
                    service: socialService,
                });
            }
            if (emailService) {
                protectedApp.register(emailProtectedRoutes, {
                    prefix: '/v1',
                    service: emailService,
                });
            }
            if (alarmService) {
                protectedApp.register(alarmRoutes, { prefix: '/v1', service: alarmService });
                protectedApp.register(alarmRoutes, { service: alarmService });
            }
            if (questionService) {
                protectedApp.register(questionRoutes, { prefix: '/v1', service: questionService });
                protectedApp.register(questionRoutes, { service: questionService });
            }
            if (coinService) {
                protectedApp.register(coinRoutes, { prefix: '/v1', service: coinService });
                protectedApp.register(coinRoutes, { service: coinService });
            }
            if (productService) {
                protectedApp.register(productRoutes, { prefix: '/v1', service: productService });
            }
            if (options.storePurchase) {
                protectedApp.register(storePaymentRoutes, {
                    prefix: '/v1',
                    service: options.storePurchase.service,
                });
            }
            if (refundAdminService) {
                protectedApp.register(refundAdminRoutes, {
                    prefix: '/v1',
                    service: refundAdminService,
                });
            }
            if (productAdminService) {
                protectedApp.register(productAdminRoutes, {
                    prefix: '/v1',
                    service: productAdminService,
                });
            }
            if (generationJobService) {
                protectedApp.register(generationJobRoutes, {
                    prefix: '/v1',
                    service: generationJobService,
                    paidOnly: preparationService !== undefined,
                });
            }
            if (recommendationService) {
                protectedApp.register(recommendationRoutes, {
                    prefix: '/v1',
                    service: recommendationService,
                    paidOnly: preparationService !== undefined,
                });
            }
            if (preparationService) {
                protectedApp.register(preparationRoutes, {
                    prefix: '/v1',
                    service: preparationService,
                });
            }
            if (questionPriceService) {
                protectedApp.register(questionPriceAdminRoutes, {
                    prefix: '/v1',
                    service: questionPriceService,
                });
            }
        });
    }

    if (options.generationJobService) {
        app.register(generationWorkerRoutes, {
            service: options.generationJobService,
            ...(options.serviceToken === undefined ? {} : { serviceToken: options.serviceToken }),
            ...(options.cronSecret === undefined ? {} : { cronSecret: options.cronSecret }),
        });
    }

    return app;
}
