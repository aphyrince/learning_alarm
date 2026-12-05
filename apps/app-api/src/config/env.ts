import { z } from 'zod';

const configSchema = z
    .object({
        NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
        HOST: z.string().trim().min(1).default('127.0.0.1'),
        PORT: z.coerce.number().int().min(1).max(65535).default(3001),
        DATABASE_URL: z
            .string()
            .url()
            .refine(
                (value) => value.startsWith('postgres://') || value.startsWith('postgresql://'),
                'DATABASE_URL must use the postgres or postgresql protocol',
            ),
        DATABASE_MAX_CONNECTIONS: z.coerce.number().int().min(1).max(5).default(1),
        DATABASE_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
        DATABASE_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(10000),
        ALARM_PENALTY_COINS: z.coerce.number().int().min(1).max(1_000_000).default(100),
        QUESTION_CORRECT_REWARD_COINS: z.coerce.number().int().min(0).max(1_000_000).default(0),
        AI_QUESTION_API_URL: z.string().url().default('http://127.0.0.1:3002'),
        AI_SERVICE_TOKEN: z.string().trim().min(32).optional(),
        CRON_SECRET: z.string().trim().min(32).optional(),
        AI_QUESTION_API_TIMEOUT_MS: z.coerce.number().int().min(1000).max(160000).default(120000),
        QUESTION_GENERATION_JOB_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
        LOG_LEVEL: z
            .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
            .default('info'),
        SOCIAL_AUTH_MODE: z.enum(['disabled', 'mock', 'live']).default('disabled'),
        EMAIL_DELIVERY_MODE: z.enum(['disabled', 'mock']).default('disabled'),
        APPLE_CLIENT_IDS: z.string().trim().min(1).optional(),
        GOOGLE_CLIENT_IDS: z.string().trim().min(1).optional(),
        NAVER_CLIENT_ID: z.string().trim().min(1).optional(),
        NAVER_CLIENT_SECRET: z.string().trim().min(1).optional(),
        REVENUECAT_MODE: z.enum(['disabled', 'sandbox']).default('disabled'),
        MOCK_COIN_PURCHASES: z.enum(['disabled', 'enabled']).default('disabled'),
        LOCAL_QUESTION_WORKER: z.enum(['disabled', 'enabled']).default('disabled'),
        REVENUECAT_WEBHOOK_AUTH: z.string().min(32).optional(),
        REVENUECAT_APP_IDS: z.string().trim().min(1).optional(),
    })
    .superRefine((config, context) => {
        if (config.MOCK_COIN_PURCHASES === 'enabled') {
            const host = URL.canParse(config.DATABASE_URL)
                ? new URL(config.DATABASE_URL).hostname.replace(/^\[|\]$/g, '')
                : '';
            if (
                config.NODE_ENV !== 'development' ||
                !['localhost', '127.0.0.1', '::1'].includes(host)
            ) {
                context.addIssue({
                    code: 'custom',
                    path: ['MOCK_COIN_PURCHASES'],
                    message: 'Mock purchases require development mode and a loopback database.',
                });
            }
        }
        if (config.LOCAL_QUESTION_WORKER === 'enabled') {
            const host = URL.canParse(config.DATABASE_URL)
                ? new URL(config.DATABASE_URL).hostname.replace(/^\[|\]$/g, '')
                : '';
            if (
                config.NODE_ENV !== 'development' ||
                !['localhost', '127.0.0.1', '::1'].includes(host) ||
                !config.AI_SERVICE_TOKEN
            ) {
                context.addIssue({
                    code: 'custom',
                    path: ['LOCAL_QUESTION_WORKER'],
                    message:
                        'Local worker requires development mode, a loopback database and AI service token.',
                });
            }
        }
        if (config.NODE_ENV === 'production' && !config.AI_SERVICE_TOKEN) {
            context.addIssue({
                code: 'custom',
                path: ['AI_SERVICE_TOKEN'],
                message: 'AI_SERVICE_TOKEN is required in production.',
            });
        }
        if (config.NODE_ENV === 'production' && !config.CRON_SECRET) {
            context.addIssue({
                code: 'custom',
                path: ['CRON_SECRET'],
                message: 'CRON_SECRET is required in production.',
            });
        }
        if (config.NODE_ENV === 'production' && config.SOCIAL_AUTH_MODE === 'mock') {
            context.addIssue({
                code: 'custom',
                path: ['SOCIAL_AUTH_MODE'],
                message: 'Mock social authentication is forbidden in production.',
            });
        }
        if (config.NODE_ENV === 'production' && config.EMAIL_DELIVERY_MODE === 'mock') {
            context.addIssue({
                code: 'custom',
                path: ['EMAIL_DELIVERY_MODE'],
                message: 'Mock email delivery is forbidden in production.',
            });
        }
        if (config.SOCIAL_AUTH_MODE === 'live') {
            for (const key of [
                'APPLE_CLIENT_IDS',
                'GOOGLE_CLIENT_IDS',
                'NAVER_CLIENT_ID',
                'NAVER_CLIENT_SECRET',
            ] as const) {
                if (!config[key])
                    context.addIssue({
                        code: 'custom',
                        path: [key],
                        message: 'Required for live social authentication.',
                    });
            }
            for (const key of ['APPLE_CLIENT_IDS', 'GOOGLE_CLIENT_IDS'] as const) {
                const ids = config[key];
                if (ids && ids.split(',').some((id) => !id.trim())) {
                    context.addIssue({
                        code: 'custom',
                        path: [key],
                        message: 'Client ID list contains an empty entry.',
                    });
                }
            }
        }
        if (config.REVENUECAT_MODE === 'sandbox') {
            if (config.NODE_ENV === 'production') {
                context.addIssue({
                    code: 'custom',
                    path: ['REVENUECAT_MODE'],
                    message: 'Sandbox credits are forbidden in production.',
                });
            }
            if (!config.REVENUECAT_WEBHOOK_AUTH || !config.REVENUECAT_WEBHOOK_AUTH.trim()) {
                context.addIssue({
                    code: 'custom',
                    path: ['REVENUECAT_WEBHOOK_AUTH'],
                    message: 'Required for RevenueCat sandbox webhooks.',
                });
            }
            if (
                !config.REVENUECAT_APP_IDS ||
                config.REVENUECAT_APP_IDS.split(',').some((id) => !id.trim())
            ) {
                context.addIssue({
                    code: 'custom',
                    path: ['REVENUECAT_APP_IDS'],
                    message: 'A nonempty app ID list is required for RevenueCat sandbox webhooks.',
                });
            }
        }
    });

export type AppConfig = z.infer<typeof configSchema>;

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
    const result = configSchema.safeParse(source);
    if (!result.success) {
        const invalidKeys = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))]
            .filter(Boolean)
            .join(', ');
        throw new Error(`Invalid App API environment configuration: ${invalidKeys}`);
    }

    return result.data;
}
