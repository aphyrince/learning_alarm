import { z } from 'zod';
import type Question from '../types/Question';
import type QuestionAttempt from '../types/QuestionAttempt';

const date = z.coerce.date().refine((value) => !Number.isNaN(value.getTime()));

const questionSchema = z.object({
    id: z.string(),
    topic: z.string(),
    prompt: z.string(),
    question: z.string(),
    selections: z.array(z.string()),
    answer: z.string(),
    explanation: z.string(),
    difficulty: z.string(),
    createdAt: date,
});

const attemptSchema = z.object({
    id: z.string(),
    userId: z.string(),
    questionId: z.string(),
    submittedAnswer: z.string(),
    isCorrect: z.boolean(),
    solvedAt: date,
    solveTime: z.number(),
});

function parse<T>(schema: z.ZodType<T>, value: unknown, message: string): T {
    const result = schema.safeParse(value);
    if (!result.success) throw new Error(message);
    return result.data;
}

export const parseQuestion = (value: unknown): Question =>
    parse(questionSchema, value, '유효하지 않은 문제 응답입니다.');
export const parseQuestions = (value: unknown): Question[] =>
    parse(z.array(questionSchema), value, '유효하지 않은 문제 목록 응답입니다.');
export const parseAttempt = (value: unknown): QuestionAttempt =>
    parse(attemptSchema, value, '유효하지 않은 풀이 기록 응답입니다.');
export const parseAttempts = (value: unknown): QuestionAttempt[] =>
    parse(z.array(attemptSchema), value, '유효하지 않은 풀이 기록 목록 응답입니다.');
