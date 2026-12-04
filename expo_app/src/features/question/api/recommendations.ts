import { z } from 'zod';
import { authorizedRequest } from '@/lib/api/authorizedRequest';
import { parseQuestion } from './schemas';
import type Question from '../types/Question';

const responseSchema = z.object({
    recommendationId: z.uuid(),
    status: z.enum(['ready', 'queued', 'running', 'failed', 'cancelled']),
    question: z.unknown().optional(),
});

export class RecommendationFailed extends Error {}

export async function requestRecommendation(input: {
    requestId: string;
    studyPrompt: string;
    difficulty: string;
    challengePercent: number;
}, signal: AbortSignal): Promise<Question> {
    const response = await authorizedRequest('/v1/question-recommendations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
        signal,
    });
    let result = responseSchema.parse(await response.json());
    const deadline = Date.now() + 5 * 60 * 1000;
    while (result.status === 'queued' || result.status === 'running') {
        if (Date.now() >= deadline) throw new Error('문제 준비 시간이 초과되었습니다.');
        await new Promise<void>((resolve, reject) => {
            if (signal.aborted) {
                reject(new Error('Request cancelled.'));
                return;
            }
            const timer = setTimeout(() => {
                signal.removeEventListener('abort', abort);
                resolve();
            }, 2000);
            const abort = () => {
                clearTimeout(timer);
                reject(new Error('Request cancelled.'));
            };
            signal.addEventListener('abort', abort, { once: true });
        });
        const poll = await authorizedRequest(`/v1/question-recommendations/${result.recommendationId}`, { signal });
        result = responseSchema.parse(await poll.json());
    }
    if (result.status !== 'ready') throw new RecommendationFailed('문제 생성에 실패했습니다.');
    return parseQuestion(result.question);
}
