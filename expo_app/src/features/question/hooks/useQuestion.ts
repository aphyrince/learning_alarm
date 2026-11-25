import { useQuery } from '@tanstack/react-query';
import { questionQueryOptions, questionsQueryOptions } from '../queries/question.queries';

export function useQuestions() {
    return useQuery(questionsQueryOptions());
}

export function useQuestion(id: string) {
    return useQuery({ ...questionQueryOptions(id), enabled: id !== '' });
}
