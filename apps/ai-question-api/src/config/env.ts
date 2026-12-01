import { z } from 'zod';

const configSchema = z
    .object({
        NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
        HOST: z.string().trim().min(1).default('127.0.0.1'),
        PORT: z.coerce.number().int().min(1).max(65535).default(3002),
        AI_SERVICE_TOKEN: z.string().trim().min(32).optional(),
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
