import { z } from 'zod';

const configSchema = z
    .object({
        NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
        HOST: z.string().trim().min(1).default('127.0.0.1'),
        PORT: z.coerce.number().int().min(1).max(65535).default(3002),
        AI_SERVICE_TOKEN: z.string().trim().min(32).optional(),
        AI_PROVIDER_MODE: z.enum(['mock', 'live']).default('mock'),
        QUESTION_GENERATOR_PROVIDER: z.enum(['openai', 'anthropic', 'gemini']).default('openai'),
        OPENAI_API_KEY: z.string().trim().min(1).optional(),
        ANTHROPIC_API_KEY: z.string().trim().min(1).optional(),
        GOOGLE_AI_API_KEY: z.string().trim().min(1).optional(),
        OPENAI_MODEL: z.string().trim().min(1).default('gpt-6-luna'),
        ANTHROPIC_MODEL: z.string().trim().min(1).default('claude-haiku-4-5-20251001'),
        GEMINI_MODEL: z.string().trim().min(1).default('gemini-3.1-flash-lite'),
        AI_PROVIDER_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(20000),
        AI_PROVIDER_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(128).max(8192).default(2000),
        AI_MAX_JOB_TOKENS: z.coerce.number().int().min(1000).max(100000).default(40000),
        AI_MAX_CONCURRENT_PROVIDER_CALLS: z.coerce.number().int().min(1).max(20).default(6),
        AI_JOB_TIMEOUT_MS: z.coerce.number().int().min(5000).max(150000).default(100000),
        LOG_LEVEL: z
            .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
            .default('info'),
    })
    .superRefine((config, context) => {
        if (config.NODE_ENV === 'production' && !config.AI_SERVICE_TOKEN) {
            context.addIssue({
                code: 'custom',
                path: ['AI_SERVICE_TOKEN'],
                message: 'AI_SERVICE_TOKEN is required in production.',
            });
        }
        if (config.NODE_ENV === 'production' && config.AI_PROVIDER_MODE !== 'live') {
            context.addIssue({
                code: 'custom',
                path: ['AI_PROVIDER_MODE'],
                message: 'AI_PROVIDER_MODE must be live in production.',
            });
        }
        if (
            config.AI_PROVIDER_MODE === 'live' &&
            (!config.OPENAI_API_KEY ||
                !config.ANTHROPIC_API_KEY ||
                !config.GOOGLE_AI_API_KEY)
        ) {
            context.addIssue({
                code: 'custom',
                path: ['OPENAI_API_KEY'],
                message: 'All three provider API keys are required in live mode.',
            });
        }
    });

export type AiQuestionConfig = z.infer<typeof configSchema>;

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AiQuestionConfig {
    const result = configSchema.safeParse(source);
    if (!result.success) {
        const invalidKeys = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))]
            .filter(Boolean)
            .join(', ');
        throw new Error(`Invalid AI Question API environment configuration: ${invalidKeys}`);
    }

    return result.data;
}
