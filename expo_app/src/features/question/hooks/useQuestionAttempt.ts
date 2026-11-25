import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useUser } from '@/features/user/hooks/useUser';
import { createAttempt } from '../api/attempts';
import { attemptKeys } from '../queries/question.keys';
import { attemptsQueryOptions } from '../queries/question.queries';

// 문제 풀이 기록을 조회하고 제출한다.
export function useQuestionAttempt() {
    const queryClient = useQueryClient();
    const userId = useUser().data?.id ?? '';

    const attempts = useQuery({ ...attemptsQueryOptions(userId), enabled: userId !== '' });

    const submit = useMutation({
        mutationKey: attemptKeys.create(),
        mutationFn: createAttempt,
        networkMode: 'always',
        retry: false,
        gcTime: 0,
        onSuccess: () => queryClient.invalidateQueries({ queryKey: attemptKeys.list(userId) }),
    });

    return { attempts, submit };
}
