import { useCallback, useEffect, useRef, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import type Question from '../types/Question';
import { RecommendationFailed, requestRecommendation } from '../api/recommendations';

export function useGeneratedQuestion(alarmId: string | undefined, studyPrompt: string | undefined, difficulty: string | undefined, challengePercent: number) {
    const [question, setQuestion] = useState<Question | null>(null);
    const [isError, setIsError] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const request = useRef<{ key: string; id: string } | null>(null);
    const terminal = useRef(false);

    useEffect(() => {
        if (alarmId === undefined || studyPrompt === undefined || difficulty === undefined) return;

        const key = JSON.stringify([alarmId, studyPrompt, difficulty, challengePercent]);
        if (request.current?.key !== key) request.current = { key, id: randomUUID() };
        const controller = new AbortController();
        setQuestion(null);
        setIsError(false);
        terminal.current = false;
        requestRecommendation({ requestId: request.current.id, studyPrompt, difficulty, challengePercent }, controller.signal)
            .then((result) => { if (!controller.signal.aborted) setQuestion(result); })
            .catch((error: unknown) => {
                if (!controller.signal.aborted) {
                    terminal.current = error instanceof RecommendationFailed;
                    setIsError(true);
                }
            });
        return () => controller.abort();
    }, [alarmId, studyPrompt, difficulty, challengePercent, attempt]);

    const retry = useCallback(() => {
        if (terminal.current && request.current) request.current.id = randomUUID();
        setAttempt((value) => value + 1);
    }, []);

    return { question, isError, isPending: !question && !isError, retry };
}
