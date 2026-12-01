import { z } from 'zod';
import { questionResponseSchema } from '../questions/schemas.js';

export const createGenerationJobBodySchema = z
    .object({
        alarmId: z.uuid(),
        requestId: z.uuid(),
    })
    .strict();

export const generationJobIdParamsSchema = z.object({ id: z.uuid() }).strict();

export const generationJobResponseSchema = z
    .object({
        jobId: z.uuid(),
        status: z.enum(['queued', 'running', 'succeeded', 'failed', 'cancelled']),
        createdAt: z.date(),
        updatedAt: z.date(),
        expiresAt: z.date(),
        failureCode: z.string().max(64).optional(),
        generationAttempts: z.number().int().min(1).max(2).optional(),
        question: questionResponseSchema.optional(),
    })
    .strict();

export type CreateGenerationJobInput = z.infer<typeof createGenerationJobBodySchema>;
export type GenerationJobResponse = z.infer<typeof generationJobResponseSchema>;
