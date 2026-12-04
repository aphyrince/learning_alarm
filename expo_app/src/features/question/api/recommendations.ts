import { z } from 'zod';
import { authorizedRequest } from '@/lib/api/authorizedRequest';
import { queryClient } from '@/lib/storage/queryClient';
import { coinKeys } from '@/features/coin/queries/coin.keys';
import { parseQuestion } from './schemas';
import type Question from '../types/Question';

const responseSchema = z.object({
    recommendationId: z.uuid(),
    status: z.enum(['ready', 'queued', 'running', 'failed', 'cancelled']),
    question: z.unknown().optional(),
});
const preparationResponseSchema = z.object({
    preparationId: z.uuid(),
    status: z.enum(['pending', 'ready', 'failed', 'cancelled']),
    failureCode: z.string().optional(),
    recommendation: responseSchema.optional(),
});

export class RecommendationFailed extends Error {}

export async function queueQuestionPreparation(input: {
    alarmId: string;
    requestId: string;
    studyPrompt: string;
    difficulty: string;
    challengePercent: number;
}) {
    const { alarmId, ...body } = input;
    try {
        const response = await authorizedRequest('/v1/question-preparations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ localAlarmId: alarmId, ...body }),
        });
        return preparationResponseSchema.parse(await response.json());
    } finally {
        void queryClient.invalidateQueries({ queryKey: coinKeys.all });
    }
}

export async function cancelQuestionPreparation(alarmId: string, reason: 'deleted' | 'disabled' | 'settings_changed' = 'deleted') {
    try {
        const response = await authorizedRequest(`/v1/question-preparations/${alarmId}?reason=${reason}`, { method: 'DELETE' });
        return z.object({ cancelled: z.boolean(), refunded: z.enum(['all', 'penalty']).optional() }).parse(await response.json());
    } finally {
        void queryClient.invalidateQueries({ queryKey: coinKeys.all });
    }
}

export async function requestRecommendation(input: {
    alarmId: string;
    requestId: string;
    studyPrompt: string;
    difficulty: string;
    challengePercent: number;
}, signal: AbortSignal): Promise<{ question: Question; preparationId: string }> {
    const { alarmId, ...recommendationInput } = input;
    const request = () => authorizedRequest('/v1/question-preparations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ localAlarmId: alarmId, ...recommendationInput }),
        signal,
    });
    let response: Response;
    try {
        response = await request();
    } finally {
        void queryClient.invalidateQueries({ queryKey: coinKeys.all });
    }
    let prepared = preparationResponseSchema.parse(await response.json());
    if (prepared.status === 'failed' || prepared.status === 'cancelled') {
        void queryClient.invalidateQueries({ queryKey: coinKeys.all });
        throw new RecommendationFailed('문제 생성에 실패했습니다.');
    }
    let result = prepared.recommendation;
    if (!result) {
        const poll = await request();
        prepared = preparationResponseSchema.parse(await poll.json());
        result = prepared.recommendation;
    }
    if (!result) throw new Error('문제를 아직 준비하지 못했습니다.');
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
        const poll = await authorizedRequest(`/v1/question-preparations/${input.alarmId}`, { signal });
        prepared = preparationResponseSchema.parse(await poll.json());
        result = prepared.recommendation;
        if (!result) throw new Error('준비된 문제 상태를 찾을 수 없습니다.');
        if (result.status === 'failed' || result.status === 'cancelled') {
            void queryClient.invalidateQueries({ queryKey: coinKeys.all });
        }
    }
    if (result.status !== 'ready') {
        void queryClient.invalidateQueries({ queryKey: coinKeys.all });
        throw new RecommendationFailed('문제 생성에 실패했습니다.');
    }
    return { question: parseQuestion(result.question), preparationId: prepared.preparationId };
}
