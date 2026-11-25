import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useUser } from '@/features/user/hooks/useUser';
import { getPurchase } from '../api/payments';
import { coinKeys } from '../queries/coin.keys';
import {
    coinBalanceQueryOptions,
    coinPaymentsQueryOptions,
    coinProductsQueryOptions,
    coinTransactionsQueryOptions,
} from '../queries/coin.queries';

interface PurchaseInput {
    productId: string;
    // 실패 후 재시도할 때 같은 값을 넘기면 중복 충전되지 않는다.
    requestId?: string;
}

// 잔액만 필요한 화면에서 불필요한 요청을 하지 않도록 따로 제공한다.
export function useCoinBalance() {
    const userId = useUser().data?.id ?? '';

    return useQuery({ ...coinBalanceQueryOptions(userId), enabled: userId !== '' });
}

export function useCoin() {
    const queryClient = useQueryClient();
    const userId = useUser().data?.id ?? '';
    const enabled = userId !== '';

    const balance = useCoinBalance();
    const transactions = useQuery({ ...coinTransactionsQueryOptions(userId), enabled });
    const payments = useQuery({ ...coinPaymentsQueryOptions(userId), enabled });
    const products = useQuery(coinProductsQueryOptions());

    const purchase = useMutation({
        mutationKey: coinKeys.purchase(),
        mutationFn: ({ productId, requestId }: PurchaseInput) => getPurchase(productId, requestId),
        networkMode: 'always',
        retry: false,
        gcTime: 0,
        onSuccess: (result) => {
            queryClient.setQueryData(coinKeys.balance(userId), result.balance);
            queryClient.invalidateQueries({ queryKey: coinKeys.transactions(userId) });
            queryClient.invalidateQueries({ queryKey: coinKeys.payments(userId) });
        },
    });

    return { balance, transactions, payments, products, purchase };
}
