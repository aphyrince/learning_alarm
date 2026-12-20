import { useRef, useState } from 'react';
import { Platform, ScrollView, Text, TouchableOpacity } from 'react-native';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import PageLayout from '@/shared/PageLayout';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import cn from '@/lib/utils/cn';
import BalanceCard from './BalanceCard';
import { useCoin } from '../hooks/useCoin';
import { useStorePurchase } from '../hooks/useStorePurchase';
import { purchaseErrorMessage, storeProductIdFor } from '../purchase/purchaseLogic';

type Outcome = { kind: 'success' | 'error'; message: string };

// App Store / Google Play 결제. 서버가 스토어에 직접 확인하고 코인을 지급한 뒤에만 거래를 완료한다.
export default function StoreChargeScreen() {
    const { t } = useTranslation();
    const { balance } = useCoin();
    const { products, prices, purchase, recovery } = useStorePurchase(true);
    const [selected, setSelected] = useState<string | null>(null);
    const [outcome, setOutcome] = useState<Outcome | null>(null);
    const inFlight = useRef(false);

    const available = (products.data ?? []).filter(
        (product) => storeProductIdFor(product, Platform.OS) !== null,
    );
    const selectedProduct = available.find((product) => product.productId === selected);
    const busy = purchase.isPending || recovery.isPending;

    const handleSelect = (productId: string) => {
        if (busy) return;
        setSelected(productId);
        setOutcome(null);
    };

    const handlePurchase = async () => {
        if (!selectedProduct || inFlight.current || busy) return;
        inFlight.current = true;
        setOutcome(null);
        try {
            const credit = await purchase.mutateAsync(selectedProduct);
            setOutcome({
                kind: 'success',
                message: t(credit.replayed ? 'coin.alreadyProcessed' : 'coin.chargeDone'),
            });
        } catch (error) {
            const message = purchaseErrorMessage(error);
            if (message) {
                console.error(error);
                setOutcome({ kind: 'error', message });
            }
        } finally {
            inFlight.current = false;
        }
    };

    return (
        <PageLayout title={t('coin.charge')}>
            <BalanceCard balance={balance.data} isError={balance.isError} />

            <Text className='text-foreground text-xl'>{t('coin.products')}</Text>
            {products.isPending && <Text className='text-foreground-secondary'>{t('common.loading')}</Text>}
            {products.isError && <Text className='text-danger'>{t('coin.productsFailed')}</Text>}
            {products.isSuccess && available.length === 0 && (
                <Text className='text-foreground-secondary'>
                    {t('coin.productsEmpty')}
                </Text>
            )}
            <ScrollView contentContainerClassName='gap-4' className='flex-grow-0'>
                {available.map((product) => {
                    const storeId = storeProductIdFor(product, Platform.OS);
                    return (
                        <TouchableOpacity
                            key={product.productId}
                            className={cn(
                                'flex flex-row items-center p-4 rounded-2xl border-2 bg-surface',
                                selected === product.productId ? 'border-primary' : 'border-surface',
                            )}
                            onPress={() => handleSelect(product.productId)}
                        >
                            <Text className='flex-1 text-foreground text-xl'>
                                {t('coin.amount', { coins: product.coins })}
                            </Text>
                            <Text className='text-foreground text-xl'>
                                {(storeId && prices.data?.[storeId]) || ''}
                            </Text>
                        </TouchableOpacity>
                    );
                })}
            </ScrollView>

            {recovery.isPending && (
                <Text className='text-foreground-secondary'>
                    {t('coin.recovering')}
                </Text>
            )}
            {recovery.isSuccess && recovery.data > 0 && (
                <Text className='text-success'>
                    {t('coin.recovered', { count: recovery.data })}
                </Text>
            )}
            {outcome && (
                <Text className={outcome.kind === 'success' ? 'text-success' : 'text-danger'}>
                    {outcome.message}
                </Text>
            )}
            {purchase.isPending && (
                <Text className='text-foreground-secondary'>
                    {t('coin.processing')}
                </Text>
            )}
            <ConFirmButton
                isPending={purchase.isPending}
                disabled={!selectedProduct || busy}
                text={t('coin.pay')}
                onPress={handlePurchase}
            />
        </PageLayout>
    );
}
