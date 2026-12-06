import { useCallback, useEffect, useRef, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import type Question from '../types/Question';
import { requestRecommendation } from '../api/recommendations';

export function useGeneratedQuestion(
    alarmId: string | undefined, studyPrompt: string | undefined, difficulty: string | undefined,
    challengePercent: number, persistedRequestId?: string, customDifficulty?: string,
) {
    const [question, setQuestion] = useState<Question | null>(null);
    const [preparationId, setPreparationId] = useState<string | undefined>();
    const [isError, setIsError] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const request = useRef<{ key: string; id: string } | null>(null);

    useEffect(() => {
        if (alarmId === undefined || studyPrompt === undefined || difficulty === undefined) return;

        const key = JSON.stringify([alarmId, studyPrompt, difficulty, customDifficulty ?? null, challengePercent]);
        if (request.current?.key !== key || (persistedRequestId && request.current.id !== persistedRequestId)) {
            request.current = { key, id: persistedRequestId ?? randomUUID() };
        }
        const controller = new AbortController();
        setQuestion(null);
        setIsError(false);
        requestRecommendation({ alarmId, requestId: request.current.id, studyPrompt, difficulty, customDifficulty, challengePercent }, controller.signal)
            .then((result) => {
                if (!controller.signal.aborted) {
                    setQuestion(result.question);
                    setPreparationId(result.preparationId);
                }
            })
            .catch((error: unknown) => {
                if (!controller.signal.aborted) {
                    setIsError(true);
                }
            });
        return () => controller.abort();
    }, [alarmId, studyPrompt, difficulty, customDifficulty, challengePercent, attempt, persistedRequestId]);

    const retry = useCallback(() => {
        if (request.current && !persistedRequestId) request.current.id = randomUUID();
        setAttempt((value) => value + 1);
    }, [persistedRequestId]);

    return { question, preparationId, isError, isPending: !question && !isError, retry };
}
