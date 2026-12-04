import { authorizedRequest } from '@/lib/api/authorizedRequest';
import type QuestionAttempt from '../types/QuestionAttempt';
import { parseAttempt, parseAttempts } from './schemas';

export interface AttemptInput {
    questionId: string;
    submittedAnswer: string | null;
    giveUp?: boolean;
    requestId?: string;
    preparationId?: string;
    solvedAt: Date;
    solveTime: number; // 초
}

export async function getAttempts(limit = 50, skip = 0): Promise<QuestionAttempt[]> {
    const response = await authorizedRequest(
        (session) =>
            `/question-attempts?userId=${encodeURIComponent(session.userId)}&limit=${limit}&skip=${skip}`,
    );

    return parseAttempts(await response.json());
}

// 정오 여부는 서버가 저장된 정답으로 계산한다.
export async function createAttempt(input: AttemptInput): Promise<QuestionAttempt> {
    const response = await authorizedRequest('/question-attempts', (session) => ({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            ...input,
            userId: session.userId,
            solvedAt: input.solvedAt.toISOString(),
        }),
    }));

    return parseAttempt(await response.json());
}
