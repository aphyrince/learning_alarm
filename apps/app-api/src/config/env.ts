import { z } from 'zod';

const configSchema = z.object({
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
    LOG_LEVEL: z
        .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
        .default('info'),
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
