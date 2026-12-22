import { z } from 'zod';
import { createAttemptBodySchema } from './modules/questions/schemas.js';
import { createAlarmBodySchema, updateAlarmBodySchema } from './modules/alarms/schemas.js';
import {
    loginBodySchema,
    signupBodySchema,
    signupVerificationBodySchema,
} from './modules/auth/schemas.js';
import {
    socialAppleBody,
    socialCodeBody,
    socialIdentityTokenBody,
    socialLinkBody,
} from './modules/auth/social-routes.js';
import {
    verifyEmailBody,
    verifyEmailCodeBody,
    resetRequestBody,
    resetPasswordBody,
    resetPasswordCodeBody,
    changePasswordBody,
} from './modules/auth/email-routes.js';
import { featureConfigSchema } from './modules/config/features.js';
import { createPaymentBodySchema, spendCoinsBodySchema } from './modules/coins/schemas.js';
import { createGenerationJobBodySchema } from './modules/generation-jobs/schemas.js';
import { storeProductSchema } from './modules/payments/products.js';
import { storePurchaseBodySchema } from './modules/payments/store-routes.js';
import { productInputSchema } from './modules/payments/product-admin.js';
import { decisionSchema } from './modules/payments/refund-admin.js';
import { recommendationInputSchema } from './modules/recommendations/schemas.js';
import { questionPriceInputSchema } from './modules/recommendations/price-admin.js';
import { preparationRequestSchema } from './modules/recommendations/preparations.js';

const schema = (value: z.ZodType) => z.toJSONSchema(value, { target: 'openapi-3.0' });
const reference = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const requestBody = (name: string) => ({
    required: true,
    content: { 'application/json': { schema: reference(name) } },
});
const jsonResponse = (description: string, value: unknown = { type: 'object' }) => ({
    description,
    content: { 'application/json': { schema: value } },
});
const bearer = [{ bearerAuth: [] }];
const idParameter = {
    name: 'id',
    in: 'path',
    required: true,
    schema: { type: 'string', format: 'uuid' },
};
const socialProviderParameter = {
    name: 'provider',
    in: 'path',
    required: true,
    schema: { type: 'string', enum: ['apple', 'google', 'naver'] },
};
const pageParameters = [
    { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
    { name: 'skip', in: 'query', schema: { type: 'integer', minimum: 0 } },
];
const errorSchema = {
    type: 'object',
    required: ['error'],
    properties: {
        error: {
            type: 'object',
            required: ['code', 'message', 'requestId'],
            properties: {
                code: { type: 'string' },
                message: { type: 'string' },
                requestId: { type: 'string' },
            },
        },
    },
};
const errorResponse = jsonResponse('Common error response.', errorSchema);
const emptyResponse = { description: 'No response body.' };
const questionSchema = {
    type: 'object',
    required: ['id', 'topic', 'prompt', 'question', 'selections', 'difficulty', 'createdAt'],
    properties: {
        id: { type: 'string', format: 'uuid' },
        topic: { type: 'string' },
        prompt: { type: 'string' },
        question: { type: 'string' },
        selections: { type: 'array', items: { type: 'string' } },
        difficulty: { type: 'string', enum: ['쉬움', '보통', '어려움', '커스텀'] },
        customDifficulty: { type: 'string', maxLength: 200 },
        createdAt: { type: 'string', format: 'date-time' },
    },
};
const generationJobSchema = {
    type: 'object',
    required: ['jobId', 'status', 'createdAt', 'updatedAt', 'expiresAt'],
    properties: {
        jobId: { type: 'string', format: 'uuid' },
        status: { type: 'string', enum: ['queued', 'running', 'succeeded', 'failed', 'cancelled'] },
        createdAt: { type: 'string', format: 'date-time' },
        updatedAt: { type: 'string', format: 'date-time' },
        expiresAt: { type: 'string', format: 'date-time' },
        failureCode: { type: 'string' },
        generationAttempts: { type: 'integer', minimum: 1, maximum: 2 },
        question: questionSchema,
    },
};
const recommendationSchema = {
    type: 'object',
    required: ['recommendationId', 'status'],
    properties: {
        recommendationId: { type: 'string', format: 'uuid' },
        status: { type: 'string', enum: ['ready', 'queued', 'running', 'failed', 'cancelled'] },
        jobId: { type: 'string', format: 'uuid' },
        failureCode: { type: 'string' },
        question: questionSchema,
    },
};

export const openApiDocument = {
    openapi: '3.0.3',
    info: {
        title: 'Learning Alarm App API',
        version: '1.0.0',
        description:
            'App API for accounts, alarms, questions, coins, and asynchronous question generation. Answers are omitted from public question responses.',
    },
    servers: [{ url: '/' }],
    tags: [
        { name: 'Authentication' },
        { name: 'Users' },
        { name: 'Alarms' },
        { name: 'Questions' },
        { name: 'Coins' },
        { name: 'Generation jobs' },
        { name: 'Operations' },
    ],
    components: {
        securitySchemes: {
            bearerAuth: { type: 'http', scheme: 'bearer' },
            serviceToken: { type: 'apiKey', in: 'header', name: 'x-service-token' },
            cronBearer: { type: 'http', scheme: 'bearer' },
            pubSubPush: { type: 'http', scheme: 'bearer' },
        },
        schemas: {
            StoreCoinProduct: schema(storeProductSchema),
            StorePurchaseRequest: schema(storePurchaseBodySchema),
            AppleNotificationRequest: schema(z.object({ signedPayload: z.string() })),
            AdminCoinProduct: schema(productInputSchema),
            RefundDecision: schema(decisionSchema),
            SignupRequest: schema(signupBodySchema),
            SignupVerificationRequest: schema(signupVerificationBodySchema),
            LoginRequest: schema(loginBodySchema),
            SocialAppleRequest: schema(socialAppleBody),
            SocialGoogleRequest: schema(socialIdentityTokenBody),
            SocialNaverRequest: schema(socialCodeBody),
            SocialLinkRequest: schema(socialLinkBody),
            VerifyEmailRequest: schema(verifyEmailBody),
            VerifyEmailCodeRequest: schema(verifyEmailCodeBody),
            FeatureConfig: schema(featureConfigSchema),
            PasswordResetRequest: schema(resetRequestBody),
            PasswordResetConfirm: schema(resetPasswordBody),
            PasswordResetCodeConfirm: schema(resetPasswordCodeBody),
            PasswordChangeRequest: schema(changePasswordBody),
            CreateAlarmRequest: schema(createAlarmBodySchema),
            UpdateAlarmRequest: schema(updateAlarmBodySchema),
            CreateQuestionAttemptRequest: schema(createAttemptBodySchema),
            SpendCoinsRequest: schema(spendCoinsBodySchema),
            CreatePaymentRequest: schema(createPaymentBodySchema),
            CreateGenerationJobRequest: schema(createGenerationJobBodySchema),
            RecommendationRequest: schema(recommendationInputSchema),
            QuestionPriceInput: schema(questionPriceInputSchema),
            QuestionPreparationRequest: schema(preparationRequestSchema),
            Recommendation: recommendationSchema,
            Question: questionSchema,
            GenerationJob: generationJobSchema,
            Error: errorSchema,
        },
    },
    paths: {
        '/health': {
            get: {
                tags: ['Operations'],
                summary: 'Check process liveness',
                responses: { '200': jsonResponse('Process is alive.', { type: 'object' }) },
            },
        },
        '/ready': {
            get: {
                tags: ['Operations'],
                summary: 'Check database readiness',
                responses: {
                    '200': jsonResponse('Database is ready.', { type: 'object' }),
                    '503': jsonResponse('Database is not ready.', {
                        type: 'object',
                        properties: { status: { type: 'string', enum: ['not_ready'] } },
                    }),
                },
            },
        },
        '/v1/auth/signup': {
            post: {
                tags: ['Authentication'],
                summary: 'Create an account',
                requestBody: requestBody('SignupRequest'),
                responses: {
                    '202': jsonResponse('Verification code sent.'),
                    '400': errorResponse,
                    '409': errorResponse,
                },
            },
        },
        '/v1/auth/signup/verify-code': {
            post: {
                tags: ['Authentication'],
                summary: 'Complete signup after email verification',
                requestBody: requestBody('SignupVerificationRequest'),
                responses: {
                    '204': { description: 'Email verified and account created.' },
                    '400': errorResponse,
                    '409': errorResponse,
                },
            },
        },
        '/v1/auth/login': {
            post: {
                tags: ['Authentication'],
                summary: 'Create a bearer session',
                requestBody: requestBody('LoginRequest'),
                responses: { '200': jsonResponse('Session created.'), '401': errorResponse },
            },
        },
        '/v1/auth/logout': {
            post: {
                tags: ['Authentication'],
                summary: 'Revoke the current session',
                security: bearer,
                responses: { '204': emptyResponse, '401': errorResponse },
            },
            '/v1/auth/email/verify': {
                post: {
                    tags: ['Authentication'],
                    summary: 'Verify an email token',
                    requestBody: requestBody('VerifyEmailRequest'),
                    responses: { '204': emptyResponse, '400': errorResponse },
                },
            },
            '/v1/auth/email/resend': {
                post: {
                    tags: ['Authentication'],
                    summary: 'Send a verification email',
                    security: bearer,
                    responses: { '204': emptyResponse, '503': errorResponse },
                },
            },
            '/v1/auth/password/reset/request': {
                post: {
                    tags: ['Authentication'],
                    summary: 'Request a password reset email',
                    requestBody: requestBody('PasswordResetRequest'),
                    responses: { '202': emptyResponse, '503': errorResponse },
                },
            },
            '/v1/auth/password/reset': {
                post: {
                    tags: ['Authentication'],
                    summary: 'Reset a password with a one-time token',
                    requestBody: requestBody('PasswordResetConfirm'),
                    responses: { '204': emptyResponse, '400': errorResponse },
                },
            },
            '/v1/auth/password/reset/verify-code': {
                post: {
                    tags: ['Authentication'],
                    summary: 'Reset a password with the six-digit code sent by email',
                    requestBody: requestBody('PasswordResetCodeConfirm'),
                    responses: { '204': emptyResponse, '400': errorResponse, '429': errorResponse },
                },
            },
            '/v1/auth/password/change': {
                post: {
                    tags: ['Authentication'],
                    summary: 'Change a password and revoke sessions',
                    security: bearer,
                    requestBody: requestBody('PasswordChangeRequest'),
                    responses: { '204': emptyResponse, '400': errorResponse },
                },
            },
            '/v1/auth/social/{provider}/challenge': {
                post: {
                    tags: ['Authentication'],
                    summary: 'Create a one-time social login challenge',
                    parameters: [socialProviderParameter],
                    responses: {
                        '200': jsonResponse('Challenge and private proof.'),
                        '429': errorResponse,
                    },
                },
            },
            '/v1/auth/social/{provider}': {
                post: {
                    tags: ['Authentication'],
                    summary: 'Authenticate with a social provider',
                    parameters: [socialProviderParameter],
                    requestBody: {
                        required: true,
                        content: {
                            'application/json': {
                                schema: {
                                    anyOf: [
                                        reference('SocialAppleRequest'),
                                        reference('SocialGoogleRequest'),
                                        reference('SocialNaverRequest'),
                                    ],
                                },
                            },
                        },
                    },
                    responses: { '200': jsonResponse('Session created.'), '401': errorResponse },
                },
            },
            '/v1/users/me/accounts': {
                get: {
                    tags: ['Users'],
                    summary: 'List connected login methods',
                    security: bearer,
                    responses: { '200': jsonResponse('Connected methods.'), '401': errorResponse },
                },
            },
            '/v1/users/me/accounts/{provider}/challenge': {
                post: {
                    tags: ['Users'],
                    summary: 'Create a one-time linking challenge',
                    security: bearer,
                    parameters: [socialProviderParameter],
                    responses: {
                        '200': jsonResponse('Challenge and private proof.'),
                        '401': errorResponse,
                    },
                },
            },
            '/v1/users/me/accounts/link': {
                post: {
                    tags: ['Users'],
                    summary: 'Link a verified social account',
                    security: bearer,
                    requestBody: requestBody('SocialLinkRequest'),
                    responses: { '204': emptyResponse, '409': errorResponse },
                },
            },
            '/v1/users/me/accounts/{provider}': {
                delete: {
                    tags: ['Users'],
                    summary: 'Remove a login method',
                    security: bearer,
                    parameters: [
                        {
                            ...socialProviderParameter,
                            schema: { type: 'string', enum: ['email', 'apple', 'google', 'naver'] },
                        },
                    ],
                    responses: { '204': emptyResponse, '409': errorResponse },
                },
            },
        },
        '/v1/users/me': {
            get: {
                tags: ['Users'],
                summary: 'Get the authenticated profile',
                security: bearer,
                responses: { '200': jsonResponse('Public profile.'), '401': errorResponse },
            },
            delete: {
                tags: ['Users'],
                summary: 'Delete the authenticated account',
                security: bearer,
                responses: { '204': emptyResponse, '401': errorResponse },
            },
        },
        '/v1/alarms': {
            get: {
                tags: ['Alarms'],
                summary: 'List owned alarms',
                security: bearer,
                parameters: pageParameters,
                responses: { '200': jsonResponse('Alarm list.'), '401': errorResponse },
            },
            post: {
                tags: ['Alarms'],
                summary: 'Create an alarm',
                security: bearer,
                requestBody: requestBody('CreateAlarmRequest'),
                responses: { '201': jsonResponse('Alarm created.'), '400': errorResponse },
            },
        },
        '/v1/alarms/{id}': {
            get: {
                tags: ['Alarms'],
                summary: 'Get an owned alarm',
                security: bearer,
                parameters: [idParameter],
                responses: { '200': jsonResponse('Alarm.'), '404': errorResponse },
            },
            patch: {
                tags: ['Alarms'],
                summary: 'Update an owned alarm',
                security: bearer,
                parameters: [idParameter],
                requestBody: requestBody('UpdateAlarmRequest'),
                responses: {
                    '200': jsonResponse('Alarm updated.'),
                    '404': errorResponse,
                    '409': errorResponse,
                },
            },
            delete: {
                tags: ['Alarms'],
                summary: 'Soft-delete an owned alarm',
                security: bearer,
                parameters: [idParameter],
                responses: { '204': emptyResponse, '404': errorResponse },
            },
        },
        '/v1/questions': {
            get: {
                tags: ['Questions'],
                summary: 'List accessible questions without answers',
                security: bearer,
                parameters: pageParameters,
                responses: {
                    '200': jsonResponse('Public questions.', {
                        type: 'array',
                        items: reference('Question'),
                    }),
                    '401': errorResponse,
                },
            },
        },
        '/v1/questions/{id}': {
            get: {
                tags: ['Questions'],
                summary: 'Get an accessible question without its answer',
                security: bearer,
                parameters: [idParameter],
                responses: {
                    '200': jsonResponse('Public question.', reference('Question')),
                    '404': errorResponse,
                },
            },
        },
        '/v1/question-attempts': {
            get: {
                tags: ['Questions'],
                summary: 'List the authenticated user’s attempts',
                security: bearer,
                parameters: pageParameters,
                responses: { '200': jsonResponse('Attempt history.'), '401': errorResponse },
            },
            post: {
                tags: ['Questions'],
                summary: 'Submit an answer or give up and receive the result',
                description:
                    'For give-up, send giveUp: true and submittedAnswer: null. Give-ups are excluded from adaptive level calculations.',
                security: bearer,
                requestBody: requestBody('CreateQuestionAttemptRequest'),
                responses: {
                    '201': jsonResponse(
                        'Attempt created; answer and explanation may now be returned.',
                    ),
                    '200': jsonResponse('Idempotent replay.'),
                    '400': errorResponse,
                    '409': errorResponse,
                },
            },
        },
        '/v1/features': {
            get: {
                tags: ['Operations'],
                summary:
                    'Public feature flags: social login providers, email verification and purchase mode',
                responses: { '200': jsonResponse('Feature configuration.', reference('FeatureConfig')) },
            },
        },
        '/v1/auth/email/verify-code': {
            post: {
                tags: ['Authentication'],
                summary: 'Verify the signed-in account email with the six-digit code',
                security: bearer,
                requestBody: requestBody('VerifyEmailCodeRequest'),
                responses: {
                    '204': emptyResponse,
                    '400': errorResponse,
                    '429': errorResponse,
                },
            },
        },
        '/v1/auth/social/naver/callback': {
            get: {
                tags: ['Authentication'],
                summary:
                    'Naver OAuth callback relay: redirects code and state to the app URL scheme',
                responses: { '302': { description: 'Redirect to learningalarmapp://naver-auth.' } },
            },
        },
        '/v1/auth/email/status': {
            get: {
                tags: ['Authentication'],
                summary: 'Read whether the signed-in account email is verified',
                security: bearer,
                responses: { '200': jsonResponse('Email verification status.') },
            },
        },
        '/v1/coin-products': {
            get: {
                tags: ['Coins'],
                summary:
                    'List legacy coin products and whether development mock purchase is available',
                deprecated: true,
                security: bearer,
                responses: { '200': jsonResponse('Coin products.') },
            },
            '/v1/notices': {
                get: {
                    tags: ['Notices'],
                    summary: 'List active notices in pinned and recent order',
                    security: bearer,
                    parameters: [
                        {
                            in: 'query',
                            name: 'limit',
                            schema: { type: 'integer', minimum: 1, maximum: 100 },
                        },
                        {
                            in: 'query',
                            name: 'skip',
                            schema: { type: 'integer', minimum: 0, maximum: 100000 },
                        },
                    ],
                    responses: { '200': jsonResponse('Notice list.'), '400': errorResponse },
                },
            },
            '/v1/notices/{id}': {
                get: {
                    tags: ['Notices'],
                    summary: 'Get an active notice',
                    security: bearer,
                    parameters: [
                        {
                            in: 'path',
                            name: 'id',
                            required: true,
                            schema: { type: 'string', format: 'uuid' },
                        },
                    ],
                    responses: { '200': jsonResponse('Notice.'), '404': errorResponse },
                },
            },
        },
        '/v1/admin/question-request-price': {
            get: {
                tags: ['Coins'],
                summary: 'Read configured question request and penalty amounts (admin only)',
                description: 'Configuration only; question prepayment is not yet implemented.',
                security: bearer,
                responses: { '200': jsonResponse('Configured amounts.'), '403': errorResponse },
            },
            put: {
                tags: ['Coins'],
                summary: 'Update configured question request and penalty amounts (admin only)',
                description: 'Configuration only; changes do not currently affect charges.',
                security: bearer,
                requestBody: requestBody('QuestionPriceInput'),
                responses: {
                    '200': jsonResponse('Updated amounts.'),
                    '400': errorResponse,
                    '403': errorResponse,
                },
            },
        },
        '/v1/store-coin-products': {
            get: {
                tags: ['Coins'],
                summary: 'List active store products without prices (store purchase sandbox or live mode)',
                security: bearer,
                responses: {
                    '200': jsonResponse('Product metadata; retrieve prices from the store.', {
                        type: 'array',
                        items: reference('StoreCoinProduct'),
                    }),
                    '503': errorResponse,
                },
                '/v1/admin/coin-products': {
                    get: {
                        tags: ['Coins'],
                        summary: 'List product versions (admin only)',
                        security: bearer,
                        parameters: pageParameters,
                        responses: {
                            '200': jsonResponse('Product versions.'),
                            '403': errorResponse,
                        },
                    },
                },
                '/v1/admin/coin-products/{code}': {
                    put: {
                        tags: ['Coins'],
                        summary: 'Create a product version (admin only)',
                        security: bearer,
                        parameters: [
                            {
                                name: 'code',
                                in: 'path',
                                required: true,
                                schema: {
                                    type: 'string',
                                    enum: ['coin_100', 'coin_500', 'coin_1000'],
                                },
                            },
                        ],
                        requestBody: requestBody('AdminCoinProduct'),
                        responses: {
                            '204': emptyResponse,
                            '400': errorResponse,
                            '403': errorResponse,
                            '409': errorResponse,
                        },
                    },
                },
                '/v1/admin/refunds': {
                    get: {
                        tags: ['Coins'],
                        summary: 'List pending refund reviews (admin only)',
                        security: bearer,
                        parameters: pageParameters,
                        responses: {
                            '200': jsonResponse('Pending refund reviews.'),
                            '403': errorResponse,
                        },
                    },
                },
                '/v1/admin/refunds/{id}': {
                    post: {
                        tags: ['Coins'],
                        summary: 'Approve or reject a refund review (admin only)',
                        security: bearer,
                        parameters: [idParameter],
                        requestBody: requestBody('RefundDecision'),
                        responses: {
                            '204': emptyResponse,
                            '403': errorResponse,
                            '404': errorResponse,
                            '409': errorResponse,
                        },
                    },
                },
            },
        },
        '/v1/payments/store': {
            post: {
                tags: ['Coins'],
                summary:
                    'Verify an App Store (StoreKit 2 JWS) or Google Play (purchaseToken) purchase and credit coins once',
                security: bearer,
                requestBody: requestBody('StorePurchaseRequest'),
                responses: {
                    '200': jsonResponse('Credited, or an idempotent replay of an earlier credit.'),
                    '400': errorResponse,
                    '403': errorResponse,
                    '404': errorResponse,
                    '409': errorResponse,
                    '503': errorResponse,
                },
            },
        },
        '/v1/store-notifications/apple': {
            post: {
                tags: ['Coins'],
                summary:
                    'App Store Server Notifications V2 receiver (authenticated by the Apple JWS signature)',
                requestBody: requestBody('AppleNotificationRequest'),
                responses: { '200': jsonResponse('Notification recorded.'), '400': errorResponse },
            },
        },
        '/v1/store-notifications/google': {
            post: {
                tags: ['Coins'],
                summary:
                    'Google Play real-time developer notification (Pub/Sub push with a Google-signed OIDC bearer token)',
                security: [{ pubSubPush: [] }],
                responses: { '200': jsonResponse('Notification recorded.'), '401': errorResponse },
            },
        },
        '/v1/coin-account': {
            get: {
                tags: ['Coins'],
                summary: 'Get the authenticated user’s coin balance',
                security: bearer,
                responses: { '200': jsonResponse('Coin account.'), '404': errorResponse },
            },
        },
        '/v1/coin-transactions': {
            get: {
                tags: ['Coins'],
                summary: 'List the authenticated user’s transactions',
                security: bearer,
                parameters: pageParameters,
                responses: { '200': jsonResponse('Transaction history.') },
            },
            post: {
                tags: ['Coins'],
                summary: 'Spend coins under the server policy',
                security: bearer,
                requestBody: requestBody('SpendCoinsRequest'),
                responses: {
                    '201': jsonResponse('Coins spent.'),
                    '400': errorResponse,
                    '409': errorResponse,
                },
            },
        },
        '/v1/payments': {
            get: {
                tags: ['Coins'],
                summary: 'List payment history',
                security: bearer,
                responses: { '200': jsonResponse('Payment history.') },
            },
            post: {
                tags: ['Coins'],
                summary: 'Create a development-only mock payment when explicitly enabled',
                description:
                    'Disabled by default. Mock mode requires development environment and a loopback database; no real store payment occurs.',
                security: bearer,
                requestBody: requestBody('CreatePaymentRequest'),
                responses: {
                    '200': jsonResponse('Mock credit or idempotent replay.'),
                    '409': errorResponse,
                    '503': errorResponse,
                },
            },
        },
        '/v1/question-recommendations': {
            post: {
                tags: ['Questions'],
                summary: 'Legacy free question recommendation (disabled in production)',
                description:
                    'Use /v1/question-preparations. This free legacy route is disabled when paid preparation is configured.',
                deprecated: true,
                security: bearer,
                requestBody: requestBody('RecommendationRequest'),
                responses: {
                    '201': jsonResponse('Recommendation created.', reference('Recommendation')),
                    '200': jsonResponse('Existing request replayed.', reference('Recommendation')),
                    '400': errorResponse,
                    '409': errorResponse,
                    '503': errorResponse,
                },
            },
        },
        '/v1/question-preparations': {
            post: {
                tags: ['Questions'],
                summary: 'Prepay and prepare one question for a local alarm',
                security: bearer,
                requestBody: requestBody('QuestionPreparationRequest'),
                responses: {
                    '201': jsonResponse('Preparation status and current recommendation.'),
                    '400': errorResponse,
                    '409': errorResponse,
                    '503': errorResponse,
                },
            },
        },
        '/v1/push-tokens': {
            put: {
                tags: ['Users'],
                summary: 'Register this device for push notifications',
                description:
                    'Body: { token: ExponentPushToken[...], platform: ios|android, locale: ko|en|ja }. A token already registered by another account moves to the caller.',
                security: bearer,
                responses: { '204': emptyResponse, '400': errorResponse, '401': errorResponse },
            },
            delete: {
                tags: ['Users'],
                summary: 'Stop push notifications for this device',
                description: 'Body: { token }. Only removes the caller\'s own token.',
                security: bearer,
                responses: { '204': emptyResponse, '400': errorResponse, '401': errorResponse },
            },
        },
        '/v1/question-preparations/resume': {
            post: {
                tags: ['Questions'],
                summary: 'Reuse the question held when an alarm was disabled',
                description:
                    'Works only when the alarm settings are unchanged. No preparation price is charged; the wrong/give-up penalty is reserved again.',
                security: bearer,
                requestBody: requestBody('QuestionPreparationRequest'),
                responses: {
                    '200': jsonResponse('{ resumed: boolean, preparation?: ... }'),
                    '409': errorResponse,
                },
            },
        },
        '/v1/question-preparations/{localAlarmId}': {
            get: {
                tags: ['Questions'],
                summary: 'Read an alarm question preparation',
                security: bearer,
                parameters: [
                    {
                        name: 'localAlarmId',
                        in: 'path',
                        required: true,
                        schema: { type: 'string', format: 'uuid' },
                    },
                ],
                responses: {
                    '200': jsonResponse('Preparation status and question.'),
                    '404': errorResponse,
                },
            },
            delete: {
                tags: ['Questions'],
                summary: 'Cancel an unused preparation and refund its penalty',
                security: bearer,
                parameters: [
                    {
                        name: 'localAlarmId',
                        in: 'path',
                        required: true,
                        schema: { type: 'string', format: 'uuid' },
                    },
                    {
                        name: 'reason',
                        in: 'query',
                        schema: {
                            type: 'string',
                            enum: ['deleted', 'disabled', 'settings_changed'],
                            default: 'deleted',
                        },
                    },
                ],
                responses: {
                    '200': jsonResponse('Cancellation and refund result.'),
                    '404': errorResponse,
                    '409': errorResponse,
                },
            },
        },
        '/v1/question-recommendations/{id}': {
            get: {
                tags: ['Questions'],
                summary: 'Poll an owned recommendation',
                security: bearer,
                parameters: [idParameter],
                responses: {
                    '200': jsonResponse('Recommendation status.', reference('Recommendation')),
                    '404': errorResponse,
                },
            },
        },
        '/v1/question-generation-jobs': {
            post: {
                tags: ['Generation jobs'],
                summary: 'Queue an idempotent question-generation job',
                security: bearer,
                requestBody: requestBody('CreateGenerationJobRequest'),
                responses: {
                    '202': jsonResponse('Job accepted for asynchronous processing.', {
                        type: 'object',
                        properties: { job: reference('GenerationJob') },
                    }),
                    '409': errorResponse,
                },
            },
        },
        '/v1/question-generation-jobs/{id}': {
            get: {
                tags: ['Generation jobs'],
                summary: 'Poll an owned generation job',
                security: bearer,
                parameters: [idParameter],
                responses: {
                    '200': jsonResponse(
                        'Job status and, when ready, a public question.',
                        reference('GenerationJob'),
                    ),
                    '404': errorResponse,
                },
            },
        },
        '/internal/v1/question-generation-jobs/process': {
            get: {
                tags: ['Generation jobs'],
                summary: 'Manually process the next queued job',
                security: [{ cronBearer: [] }],
                responses: {
                    '200': jsonResponse('Job processed.'),
                    '204': emptyResponse,
                    '401': errorResponse,
                },
            },
            post: {
                tags: ['Generation jobs'],
                summary: 'Process the next queued job (service caller)',
                security: [{ serviceToken: [] }],
                responses: {
                    '200': jsonResponse('Job processed.'),
                    '204': emptyResponse,
                    '401': errorResponse,
                },
            },
        },
    },
};
