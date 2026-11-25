import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useUser } from '@/features/user/hooks/useUser';
import { spendCoins, type SpendInput } from '../api/spend';
import { coinKeys } from '../queries/coin.keys';

// 코인을 차감하고 잔액 캐시를 갱신한다.
export function useSpendCoin() {
    const queryClient = useQueryClient();
    const userId = useUser().data?.id ?? '';

    return useMutation({
        mutationKey: coinKeys.spend(),
        mutationFn: (input: SpendInput) => spendCoins(input),
        networkMode: 'always',
        retry: false,
        gcTime: 0,
        onSuccess: (result) => {
            queryClient.setQueryData(coinKeys.balance(userId), result.balance);
            queryClient.invalidateQueries({ queryKey: coinKeys.transactions(userId) });
        },
    });
}
