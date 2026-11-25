import { queryOptions } from '@tanstack/react-query';
import { getAttempts } from '../api/attempts';
import { getQuestion, getQuestions } from '../api/questions';
import { freshQuery } from '@/lib/storage/freshQuery';
import { attemptKeys, questionKeys } from './question.keys';

const fresh = freshQuery;

export const questionsQueryOptions = () =>
    queryOptions({ queryKey: questionKeys.list(), queryFn: () => getQuestions(), ...fresh });

export const questionQueryOptions = (id: string) =>
    queryOptions({ queryKey: questionKeys.detail(id), queryFn: () => getQuestion(id), ...fresh });

export const attemptsQueryOptions = (userId: string) =>
    queryOptions({ queryKey: attemptKeys.list(userId), queryFn: () => getAttempts(), ...fresh });
