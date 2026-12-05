import { z } from 'zod';
import { questionResponseSchema } from '../questions/schemas.js';

export const recommendationInputSchema = z
    .object({
        requestId: z.uuid(),
        studyPrompt: z.string().trim().min(1).max(50),
        difficulty: z.enum(['쉬움', '보통', '어려움', '커스텀']),
        customDifficulty: z.string().trim().min(1).max(200).optional(),
        challengePercent: z.number().int().min(0).max(100).default(0),
    })
    .strict()
    .refine((value) => (value.difficulty === '커스텀') === (value.customDifficulty !== undefined), {
        path: ['customDifficulty'],
        message: 'A custom description is required only for custom difficulty.',
    });

export const recommendationResponseSchema = z
    .object({
        recommendationId: z.uuid(),
        status: z.enum(['ready', 'queued', 'running', 'failed', 'cancelled']),
        jobId: z.uuid().optional(),
        failureCode: z.string().optional(),
        question: questionResponseSchema.optional(),
    })
    .strict();

export type RecommendationInput = z.infer<typeof recommendationInputSchema>;
export type RecommendationResponse = z.infer<typeof recommendationResponseSchema>;
