import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useUser } from '@/features/user/hooks/useUser';
import { createAttempt } from '../api/attempts';
import { attemptKeys, questionKeys } from '../queries/question.keys';
import { attemptsQueryOptions } from '../queries/question.queries';
import { coinKeys } from '@/features/coin/queries/coin.keys';

// 풀이를 제출한다. 풀이 기록 목록은 가져오지 않으므로 알람 풀이 화면에서 쓴다.
export function useSubmitAttempt() {
    const queryClient = useQueryClient();
    const userId = useUser().data?.id ?? '';

    return useMutation({
        mutationKey: attemptKeys.create(),
        mutationFn: createAttempt,
        networkMode: 'always',
        retry: false,
        gcTime: 0,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: attemptKeys.list(userId) });
            queryClient.invalidateQueries({ queryKey: coinKeys.balance(userId) });
            queryClient.invalidateQueries({ queryKey: coinKeys.transactions(userId) });
            // 푼 문제가 문제 목록에 새로 나타난다.
            queryClient.invalidateQueries({ queryKey: questionKeys.list() });
        },
    });
}

// 문제 풀이 기록을 조회하고 제출한다.
export function useQuestionAttempt() {
    const userId = useUser().data?.id ?? '';
    const attempts = useQuery({ ...attemptsQueryOptions(userId), enabled: userId !== '' });
    const submit = useSubmitAttempt();

    return { attempts, submit };
}
