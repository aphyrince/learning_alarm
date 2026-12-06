import { z } from 'zod';

export const difficultySchema = z.enum(['쉬움', '보통', '어려움', '커스텀']);

export const generateQuestionRequestSchema = z
    .object({
        jobId: z.uuid(),
        requestId: z.uuid(),
        studyPrompt: z.string().trim().min(1).max(50),
        difficulty: difficultySchema,
        customDifficulty: z.string().trim().min(1).max(200).optional(),
        excludedQuestions: z.array(z.string().trim().min(1).max(300)).max(50).optional(),
    })
    .strict()
    .refine((value) => (value.difficulty === '커스텀') === (value.customDifficulty !== undefined), {
        path: ['customDifficulty'],
        message: 'A custom difficulty description is required only for custom difficulty.',
    });

export const generatedQuestionShapeSchema = z
    .object({
        topic: z.string().trim().min(1).max(100),
        prompt: z.string().trim().min(1).max(50),
        question: z.string().trim().min(1).max(8_000),
        selections: z.array(z.string().trim().min(1).max(1_000)).min(2).max(8),
        answer: z.string().trim().min(1).max(1_000),
        explanation: z.string().trim().min(1).max(8_000),
        difficulty: difficultySchema,
    })
    .strict();

export const generatedQuestionSchema = generatedQuestionShapeSchema
    .refine((question) => new Set(question.selections).size === question.selections.length, {
        message: 'Selections must be distinct.',
        path: ['selections'],
    })
    .refine((question) => question.selections.includes(question.answer), {
        message: 'Answer must match exactly one selection.',
        path: ['answer'],
    });

export type GenerateQuestionRequest = z.infer<typeof generateQuestionRequestSchema>;
export type GeneratedQuestion = z.infer<typeof generatedQuestionSchema>;
