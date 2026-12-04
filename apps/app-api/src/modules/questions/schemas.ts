import { z } from 'zod';

const difficultySchema = z.enum(['쉬움', '보통', '어려움', '커스텀']);

export const questionIdParamsSchema = z.object({ id: z.uuid() }).strict();

export const listQuestionsQuerySchema = z
    .object({
        limit: z.coerce.number().int().min(1).max(100).default(50),
        skip: z.coerce.number().int().min(0).max(100_000).default(0),
    })
    .strict();

export const listAttemptsQuerySchema = z
    .object({
        limit: z.coerce.number().int().min(1).max(100).default(50),
        skip: z.coerce.number().int().min(0).max(100_000).default(0),
        userId: z.uuid().optional(),
    })
    .strict();

export const createAttemptBodySchema = z
    .object({
        requestId: z.string().min(1).max(128).optional(),
        preparationId: z.uuid().optional(),
        userId: z.uuid().optional(),
        questionId: z.uuid(),
        submittedAnswer: z.string().trim().min(1).max(2_000).nullable().optional(),
        giveUp: z.boolean().optional(),
        solvedAt: z.iso.datetime().optional(),
        solveTime: z.number().int().min(0).max(86_400),
    })
    .strict()
    .refine((value) => value.giveUp === true ? value.submittedAnswer == null : typeof value.submittedAnswer === 'string', {
        path: ['submittedAnswer'],
        message: 'Submit a selection, or omit it when giving up.',
    });

export const questionResponseSchema = z.object({
    id: z.uuid(),
    topic: z.string(),
    prompt: z.string(),
    question: z.string(),
    selections: z.array(z.string()),
    difficulty: difficultySchema,
    customDifficulty: z.string().optional(),
    createdAt: z.date(),
});

export const attemptResponseSchema = z.object({
    id: z.uuid(),
    userId: z.uuid(),
    questionId: z.uuid(),
    submittedAnswer: z.string().nullable(),
    giveUp: z.boolean().optional(),
    isCorrect: z.boolean(),
    solvedAt: z.date(),
    solveTime: z.number().int().nonnegative(),
    correctAnswer: z.string(),
    explanation: z.string(),
});

export type CreateAttemptInput = z.infer<typeof createAttemptBodySchema>;
export type QuestionResponse = z.infer<typeof questionResponseSchema>;
export type AttemptResponse = z.infer<typeof attemptResponseSchema>;
