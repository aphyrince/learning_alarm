import { queryOptions } from '@tanstack/react-query';
import { getAttempts } from '../api/attempts';
import { getQuestion, getQuestions } from '../api/questions';
import { parseQuestion, parseQuestions } from '../api/schemas';
import { freshQuery } from '@/lib/storage/freshQuery';
import { attemptKeys, questionKeys } from './question.keys';

const fresh = freshQuery;

// 저장소에서 복원된 캐시는 Date가 ISO 문자열로 바뀌어 있으므로, 읽을 때 다시 Date로 변환한다.
export const questionsQueryOptions = () =>
    queryOptions({
        queryKey: questionKeys.list(),
        queryFn: () => getQuestions(),
        select: parseQuestions,
        ...fresh,
    });

export const questionQueryOptions = (id: string) =>
    queryOptions({
        queryKey: questionKeys.detail(id),
        queryFn: () => getQuestion(id),
        select: parseQuestion,
        ...fresh,
    });

export const attemptsQueryOptions = (userId: string) =>
    queryOptions({ queryKey: attemptKeys.list(userId), queryFn: () => getAttempts(), ...fresh });
