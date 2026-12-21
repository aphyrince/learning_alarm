import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useUser } from '@/features/user/hooks/useUser';
import { t } from '@/lib/i18n';
import { cachedQuery, freshness } from '@/lib/storage/freshQuery';
import { coinKeys } from '../queries/coin.keys';
import {
    finishPurchase,
    findUnfinishedPurchases,
    loadStorePrices,
    purchaseProduct,
    type PendingStorePurchase,
} from '../purchase/storeIap';
import { submitStoreTransaction, type StoreCredit } from '../purchase/storePayment';
import { getStoreProducts } from '../purchase/storeProducts';
import {
    canFinishWithoutCredit,
    PurchaseError,
    type StorePlatform,
    type StoreProduct,
} from '../purchase/purchaseLogic';

function currentPlatform(): StorePlatform {
    if (Platform.OS === 'ios' || Platform.OS === 'android') return Platform.OS;
    throw new PurchaseError('unavailable', t('purchase.deviceUnsupported'));
}

// 서버가 스토어에 확인하고 코인을 지급한 뒤에만 스토어 거래를 소비/완료한다.
async function creditAndFinish(pending: PendingStorePurchase): Promise<StoreCredit> {
    let credit: StoreCredit;
    try {
        credit = await submitStoreTransaction(currentPlatform(), pending.transaction);
    } catch (error) {
        if (canFinishWithoutCredit(error)) await finishPurchase(pending.purchase);
        throw error;
    }
    await finishPurchase(pending.purchase);
    return credit;
}

// 스토어 결제 모드(sandbox/live)에서만 쓰는 상품 목록, 결제, 미완료 거래 복구.
export function useStorePurchase(enabled: boolean) {
    const queryClient = useQueryClient();
    const userId = useUser().data?.id ?? '';

    const refreshCoins = (balance?: number) => {
        if (balance !== undefined) queryClient.setQueryData(coinKeys.balance(userId), balance);
        queryClient.invalidateQueries({ queryKey: coinKeys.balance(userId) });
        queryClient.invalidateQueries({ queryKey: coinKeys.transactions(userId) });
        queryClient.invalidateQueries({ queryKey: coinKeys.payments(userId) });
    };

    const products = useQuery({
        queryKey: [...coinKeys.all, 'storeProducts'] as const,
        queryFn: getStoreProducts,
        enabled,
        ...cachedQuery(freshness.products),
    });
    const prices = useQuery({
        queryKey: [...coinKeys.all, 'storePrices', userId] as const,
        queryFn: () => loadStorePrices(products.data ?? []),
        enabled: enabled && products.isSuccess,
        staleTime: 5 * 60 * 1000,
    });

    const purchase = useMutation<StoreCredit, unknown, StoreProduct>({
        mutationKey: [...coinKeys.purchase(), 'store'],
        mutationFn: async (product) => creditAndFinish(await purchaseProduct(product, userId)),
        networkMode: 'always',
        retry: false,
        gcTime: 0,
        onSuccess: (credit) => refreshCoins(credit.balance),
    });

    // 화면을 열 때 한 번, 이전에 완료되지 않은 거래를 서버에 다시 보낸다(멱등).
    const recovery = useMutation<number, unknown, StoreProduct[]>({
        mutationKey: [...coinKeys.purchase(), 'recover'],
        mutationFn: async (list) => {
            let credited = 0;
            for (const pending of await findUnfinishedPurchases(list)) {
                try {
                    if (!(await creditAndFinish(pending)).replayed) credited += 1;
                } catch (error) {
                    console.warn('미완료 결제를 반영하지 못했습니다.', error);
                }
            }
            return credited;
        },
        networkMode: 'always',
        retry: false,
        gcTime: 0,
        onSettled: () => refreshCoins(),
    });
    const recovered = useRef(false);
    const { mutate: recover } = recovery;
    useEffect(() => {
        if (!enabled || !products.isSuccess || userId === '' || recovered.current) return;
        recovered.current = true;
        recover(products.data);
    }, [enabled, products.isSuccess, products.data, userId, recover]);

    return { products, prices, purchase, recovery };
}
