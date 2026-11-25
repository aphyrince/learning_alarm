import { queryOptions } from '@tanstack/react-query';
import { getAttempts } from '../api/attempts';
import { getQuestion, getQuestions } from '../api/questions';
import { attemptKeys, questionKeys } from './question.keys';

const fresh = { staleTime: 0, refetchOnMount: 'always', retry: false } as const;

export const questionsQueryOptions = () =>
    queryOptions({ queryKey: questionKeys.list(), queryFn: () => getQuestions(), ...fresh });

export const questionQueryOptions = (id: string) =>
    queryOptions({ queryKey: questionKeys.detail(id), queryFn: () => getQuestion(id), ...fresh });

export const attemptsQueryOptions = (userId: string) =>
    queryOptions({ queryKey: attemptKeys.list(userId), queryFn: () => getAttempts(), ...fresh });
