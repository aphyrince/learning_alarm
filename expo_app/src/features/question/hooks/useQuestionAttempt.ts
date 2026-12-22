import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useUser } from '@/features/user/hooks/useUser';
import { createAttempt } from '../api/attempts';
import { attemptKeys } from '../queries/question.keys';
import { coinKeys } from '@/features/coin/queries/coin.keys';

// 풀이를 제출한다. 받은 결과는 화면에서 saveRecords로 기기에 저장한다.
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
        },
    });
}
