import { z } from 'zod';
import { dateSchema, parseWith } from '@/lib/api/schema';
import type Question from '../types/Question';
import type QuestionAttempt from '../types/QuestionAttempt';

const questionSchema = z.object({
    id: z.string(),
    topic: z.string(),
    prompt: z.string(),
    question: z.string(),
    selections: z.array(z.string()),
    answer: z.string().optional(),
    explanation: z.string().optional(),
    difficulty: z.string(),
    createdAt: dateSchema,
});

const attemptSchema = z.object({
    id: z.string(),
    userId: z.string(),
    questionId: z.string(),
    submittedAnswer: z.string().nullable(),
    giveUp: z.boolean().optional(),
    isCorrect: z.boolean(),
    solvedAt: dateSchema,
    solveTime: z.number(),
    correctAnswer: z.string().optional(),
    explanation: z.string().optional(),
});

export const parseQuestion = parseWith<Question>(
    questionSchema,
    '유효하지 않은 문제 응답입니다.',
);
export const parseQuestions = parseWith<Question[]>(
    z.array(questionSchema),
    '유효하지 않은 문제 목록 응답입니다.',
);
export const parseAttempt = parseWith<QuestionAttempt>(
    attemptSchema,
    '유효하지 않은 풀이 기록 응답입니다.',
);
export const parseAttempts = parseWith<QuestionAttempt[]>(
    z.array(attemptSchema),
    '유효하지 않은 풀이 기록 목록 응답입니다.',
);
