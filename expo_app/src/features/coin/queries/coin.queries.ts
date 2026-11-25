import { queryOptions } from '@tanstack/react-query';
import { getBalance } from '../api/balance';
import { getPaymentList } from '../api/payments';
import { getProducts } from '../api/products';
import { getTransactions } from '../api/transactions';
import { coinKeys } from './coin.keys';

const fresh = { staleTime: 0, refetchOnMount: 'always', retry: false } as const;

export const coinProductsQueryOptions = () =>
    queryOptions({
        queryKey: coinKeys.products(),
        queryFn: getProducts,
        ...fresh,
    });

export const coinBalanceQueryOptions = (userId: string) =>
    queryOptions({
        queryKey: coinKeys.balance(userId),
        queryFn: getBalance,
        ...fresh,
    });

export const coinTransactionsQueryOptions = (userId: string) =>
    queryOptions({
        queryKey: coinKeys.transactions(userId),
        queryFn: getTransactions,
        ...fresh,
    });

export const coinPaymentsQueryOptions = (userId: string) =>
    queryOptions({
        queryKey: coinKeys.payments(userId),
        queryFn: getPaymentList,
        ...fresh,
    });
