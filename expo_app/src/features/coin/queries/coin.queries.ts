import { queryOptions } from '@tanstack/react-query';
import { getBalance } from '../api/balance';
import { getPaymentList } from '../api/payments';
import { getProducts } from '../api/products';
import { getTransactions } from '../api/transactions';
import { cachedQuery, freshness } from '@/lib/storage/freshQuery';
import { coinKeys } from './coin.keys';

export const coinProductsQueryOptions = () =>
    queryOptions({
        queryKey: coinKeys.products(),
        queryFn: getProducts,
        ...cachedQuery(freshness.products),
    });

export const coinBalanceQueryOptions = (userId: string) =>
    queryOptions({
        queryKey: coinKeys.balance(userId),
        queryFn: getBalance,
        ...cachedQuery(freshness.balance),
    });

export const coinTransactionsQueryOptions = (userId: string) =>
    queryOptions({
        queryKey: coinKeys.transactions(userId),
        queryFn: getTransactions,
        ...cachedQuery(freshness.transactions),
    });

export const coinPaymentsQueryOptions = (userId: string) =>
    queryOptions({
        queryKey: coinKeys.payments(userId),
        queryFn: getPaymentList,
        ...cachedQuery(freshness.transactions),
    });
