import { useCallback, useEffect, useState } from 'react';
import type Question from '../types/Question';
import { requestQuestion } from '../api/dummyQuestion';

// 알람의 학습 주제로 문제를 요청한다. 정답이 포함되므로 쿼리 캐시(저장소)에 넣지 않고 상태로만 둔다.
export function useGeneratedQuestion(studyPrompt: string | undefined, difficulty: string | undefined) {
    const [question, setQuestion] = useState<Question | null>(null);
    const [isError, setIsError] = useState(false);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (studyPrompt === undefined || difficulty === undefined) return;

        let cancelled = false;
        setIsError(false);
        requestQuestion(studyPrompt, difficulty)
            .then((result) => !cancelled && setQuestion(result))
            .catch(() => !cancelled && setIsError(true));

        return () => {
            cancelled = true;
        };
    }, [studyPrompt, difficulty, attempt]);

    const retry = useCallback(() => setAttempt((value) => value + 1), []);

    return { question, isError, isPending: !question && !isError, retry };
}
