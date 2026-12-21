import { z } from 'zod';

export type SocialProviderFlags = { apple: boolean; google: boolean; naver: boolean };

// Unset means every provider; a list narrows live mode to the providers that have credentials.
export function enabledSocialProviders(list: string | undefined): SocialProviderFlags {
    if (list === undefined) return { apple: true, google: true, naver: true };
    const names = new Set(list.split(',').map((name) => name.trim()));
    return { apple: names.has('apple'), google: names.has('google'), naver: names.has('naver') };
}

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
        // Expo 계정에서 푸시 보안(Enhanced Security)을 켰을 때만 필요하다.
        EXPO_ACCESS_TOKEN: z.string().trim().min(1).optional(),
        AI_QUESTION_API_TIMEOUT_MS: z.coerce.number().int().min(1000).max(160000).default(120000),
        QUESTION_GENERATION_JOB_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
        LOG_LEVEL: z
            .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
            .default('info'),
        SOCIAL_AUTH_MODE: z.enum(['disabled', 'mock', 'live']).default('disabled'),
        EMAIL_DELIVERY_MODE: z.enum(['disabled', 'mock', 'smtp']).default('disabled'),
        SMTP_HOST: z.string().trim().min(1).default('smtp.gmail.com'),
        SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(465),
        SMTP_USER: z.string().trim().min(1).optional(),
        SMTP_PASSWORD: z.string().trim().min(1).optional(),
        EMAIL_FROM: z.string().trim().min(3).max(254).optional(),
        SOCIAL_AUTH_PROVIDERS: z
            .string()
            .trim()
            .min(1)
            .refine(
                (value) =>
                    value
                        .split(',')
                        .every((name) => ['apple', 'google', 'naver'].includes(name.trim())),
                'SOCIAL_AUTH_PROVIDERS must list apple, google and/or naver.',
            )
            .optional(),
        APPLE_CLIENT_IDS: z.string().trim().min(1).optional(),
        GOOGLE_CLIENT_IDS: z.string().trim().min(1).optional(),
        NAVER_CLIENT_ID: z.string().trim().min(1).optional(),
        NAVER_CLIENT_SECRET: z.string().trim().min(1).optional(),
        STORE_PURCHASE_MODE: z.enum(['disabled', 'sandbox', 'live']).default('disabled'),
        MOCK_COIN_PURCHASES: z.enum(['disabled', 'enabled']).default('disabled'),
        MOCK_COIN_PURCHASE_USER_IDS: z.string().trim().optional(),
        LOCAL_QUESTION_WORKER: z.enum(['disabled', 'enabled']).default('disabled'),
        APPLE_IAP_BUNDLE_ID: z.string().trim().min(1).optional(),
        APPLE_IAP_APP_ID: z.string().trim().regex(/^\d+$/).optional(),
        GOOGLE_PLAY_PACKAGE_NAME: z.string().trim().min(1).optional(),
        GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: z.string().trim().min(1).optional(),
        GOOGLE_PLAY_RTDN_AUDIENCE: z.string().trim().url().optional(),
        GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT: z.string().trim().min(3).optional(),
    })
    .superRefine((config, context) => {
        const mockPurchaseUserIds = config.MOCK_COIN_PURCHASE_USER_IDS?.split(',').map((id) =>
            id.trim(),
        );
        const hasInvalidMockPurchaseUserIds = mockPurchaseUserIds?.some(
            (id) => !id || !z.uuid().safeParse(id).success,
        );
        if (hasInvalidMockPurchaseUserIds) {
            context.addIssue({
                code: 'custom',
                path: ['MOCK_COIN_PURCHASE_USER_IDS'],
                message: 'Must be a comma-separated list of user UUIDs.',
            });
        }
        if (
            config.MOCK_COIN_PURCHASE_USER_IDS !== undefined &&
            config.MOCK_COIN_PURCHASES !== 'enabled'
        ) {
            context.addIssue({
                code: 'custom',
                path: ['MOCK_COIN_PURCHASE_USER_IDS'],
                message: 'Requires MOCK_COIN_PURCHASES=enabled.',
            });
        }
        if (config.MOCK_COIN_PURCHASES === 'enabled') {
            const host = URL.canParse(config.DATABASE_URL)
                ? new URL(config.DATABASE_URL).hostname.replace(/^\[|\]$/g, '')
                : '';
            const localDevelopment =
                config.NODE_ENV !== 'development' ||
                !['localhost', '127.0.0.1', '::1'].includes(host);
            const productionWithAllowlist =
                config.NODE_ENV === 'production' &&
                (mockPurchaseUserIds?.length ?? 0) > 0 &&
                !hasInvalidMockPurchaseUserIds;
            if (config.STORE_PURCHASE_MODE !== 'disabled') {
                context.addIssue({
                    code: 'custom',
                    path: ['MOCK_COIN_PURCHASES'],
                    message: 'Mock purchases cannot be enabled together with store purchases.',
                });
            }
            if (localDevelopment && !productionWithAllowlist) {
                context.addIssue({
                    code: 'custom',
                    path: ['MOCK_COIN_PURCHASES'],
                    message:
                        'Mock purchases require development with a loopback database, or production with MOCK_COIN_PURCHASE_USER_IDS.',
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
        if (config.EMAIL_DELIVERY_MODE === 'smtp') {
            for (const key of ['SMTP_USER', 'SMTP_PASSWORD'] as const) {
                if (!config[key])
                    context.addIssue({
                        code: 'custom',
                        path: [key],
                        message: 'Required for SMTP email delivery.',
                    });
            }
        }
        if (config.SOCIAL_AUTH_MODE === 'live') {
            const enabled = enabledSocialProviders(config.SOCIAL_AUTH_PROVIDERS);
            const required: (
                | 'APPLE_CLIENT_IDS'
                | 'GOOGLE_CLIENT_IDS'
                | 'NAVER_CLIENT_ID'
                | 'NAVER_CLIENT_SECRET'
            )[] = [];
            if (enabled.apple) required.push('APPLE_CLIENT_IDS');
            if (enabled.google) required.push('GOOGLE_CLIENT_IDS');
            if (enabled.naver) required.push('NAVER_CLIENT_ID', 'NAVER_CLIENT_SECRET');
            for (const key of required) {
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
        if (config.STORE_PURCHASE_MODE !== 'disabled') {
            if (config.STORE_PURCHASE_MODE === 'sandbox' && config.NODE_ENV === 'production') {
                context.addIssue({
                    code: 'custom',
                    path: ['STORE_PURCHASE_MODE'],
                    message: 'Sandbox store purchases are forbidden in production.',
                });
            }
            const googleParts = [
                config.GOOGLE_PLAY_PACKAGE_NAME,
                config.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON,
            ];
            const googleConfigured = googleParts.every(Boolean);
            if (googleParts.some(Boolean) && !googleConfigured) {
                for (const key of [
                    'GOOGLE_PLAY_PACKAGE_NAME',
                    'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON',
                ] as const) {
                    if (!config[key])
                        context.addIssue({
                            code: 'custom',
                            path: [key],
                            message: 'Required together for Google Play purchases.',
                        });
                }
            }
            if (
                config.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON &&
                !isServiceAccountJson(config.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON)
            ) {
                context.addIssue({
                    code: 'custom',
                    path: ['GOOGLE_PLAY_SERVICE_ACCOUNT_JSON'],
                    message: 'Must be a service account JSON with client_email and private_key.',
                });
            }
            const rtdn = [
                config.GOOGLE_PLAY_RTDN_AUDIENCE,
                config.GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT,
            ];
            if (rtdn.some(Boolean) && (!rtdn.every(Boolean) || !googleConfigured)) {
                context.addIssue({
                    code: 'custom',
                    path: ['GOOGLE_PLAY_RTDN_AUDIENCE'],
                    message:
                        'RTDN needs the audience, the push service account and the Google Play purchase settings.',
                });
            }
            if (!config.APPLE_IAP_BUNDLE_ID && !googleConfigured) {
                context.addIssue({
                    code: 'custom',
                    path: ['APPLE_IAP_BUNDLE_ID'],
                    message:
                        'Configure at least one store: APPLE_IAP_BUNDLE_ID or the Google Play settings.',
                });
            }
        }
    });

function isServiceAccountJson(value: string): boolean {
    try {
        const parsed: unknown = JSON.parse(value);
        if (typeof parsed !== 'object' || parsed === null) return false;
        const { client_email: email, private_key: key } = parsed as Record<string, unknown>;
        return (
            typeof email === 'string' &&
            email.includes('@') &&
            typeof key === 'string' &&
            key.includes('PRIVATE KEY')
        );
    } catch {
        return false;
    }
}

export type AppConfig = z.infer<typeof configSchema>;

export function parseMockPurchaseUserIds(
    value: string | undefined,
): ReadonlySet<string> | undefined {
    if (value === undefined) return undefined;
    return new Set(value.split(',').map((id) => id.trim().toLowerCase()));
}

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
