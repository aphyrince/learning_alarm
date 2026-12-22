import { queryOptions } from '@tanstack/react-query';
import { getAttempts } from '../api/attempts';
import { getQuestion, getQuestions } from '../api/questions';
import { parseQuestion, parseQuestions } from '../api/schemas';
import { cachedQuery, freshness } from '@/lib/storage/freshQuery';
import { attemptKeys, questionKeys } from './question.keys';

// 저장소에서 복원된 캐시는 Date가 ISO 문자열로 바뀌어 있으므로, 읽을 때 다시 Date로 변환한다.
export const questionsQueryOptions = () =>
    queryOptions({
        queryKey: questionKeys.list(),
        queryFn: () => getQuestions(),
        select: parseQuestions,
        ...cachedQuery(freshness.questions),
    });

export const questionQueryOptions = (id: string) =>
    queryOptions({
        queryKey: questionKeys.detail(id),
        queryFn: () => getQuestion(id),
        select: parseQuestion,
        // 만들어진 문제는 바뀌지 않는다.
        ...cachedQuery(freshness.immutable),
    });

export const attemptsQueryOptions = (userId: string) =>
    queryOptions({ queryKey: attemptKeys.list(userId), queryFn: () => getAttempts(), ...cachedQuery(freshness.attempts) });
