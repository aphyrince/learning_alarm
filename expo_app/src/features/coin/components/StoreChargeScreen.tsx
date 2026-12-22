import { useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import cn from '@/lib/utils/cn';
import ChargeLayout from './ChargeLayout';
import CoinProductCard from './CoinProductCard';
import Text from '@/shared/Text';
import { useCoinBalance } from '../hooks/useCoin';
import { useStorePurchase } from '../hooks/useStorePurchase';
import { purchaseErrorMessage, storeProductIdFor } from '../purchase/purchaseLogic';

type Outcome = { kind: 'success' | 'error'; message: string };

// App Store / Google Play 결제. 서버가 스토어에 직접 확인하고 코인을 지급한 뒤에만 거래를 완료한다.
export default function StoreChargeScreen() {
    const { t } = useTranslation();
    const balance = useCoinBalance();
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

    const priceOf = (product: (typeof available)[number]) => {
        const storeId = storeProductIdFor(product, Platform.OS);
        return (storeId && prices.data?.[storeId]) || '';
    };

    return (
        <ChargeLayout
            balance={balance.data}
            balanceError={balance.isError}
            status={
                <>
                    {products.isPending && (
                        <Text className='text-foreground-secondary'>{t('common.loading')}</Text>
                    )}
                    {products.isError && (
                        <Text className='text-danger'>{t('coin.productsFailed')}</Text>
                    )}
                    {products.isSuccess && available.length === 0 && (
                        <Text className='text-foreground-secondary'>{t('coin.productsEmpty')}</Text>
                    )}
                </>
            }
            products={available.map((product) => (
                <CoinProductCard
                    key={product.productId}
                    coins={product.coins}
                    priceLabel={priceOf(product)}
                    selected={selected === product.productId}
                    disabled={busy}
                    onPress={() => handleSelect(product.productId)}
                />
            ))}
            footerNote={
                <>
                    {recovery.isPending && (
                        <Text className='text-foreground-secondary text-center'>
                            {t('coin.recovering')}
                        </Text>
                    )}
                    {recovery.isSuccess && recovery.data > 0 && (
                        <Text className='text-success text-center'>
                            {t('coin.recovered', { count: recovery.data })}
                        </Text>
                    )}
                    {outcome && (
                        <Text
                            className={cn(
                                'text-center',
                                outcome.kind === 'success' ? 'text-success' : 'text-danger',
                            )}
                        >
                            {outcome.message}
                        </Text>
                    )}
                    {purchase.isPending && (
                        <Text className='text-foreground-secondary text-center'>
                            {t('coin.processing')}
                        </Text>
                    )}
                </>
            }
            summary={
                selectedProduct
                    ? [t('coin.amount', { coins: selectedProduct.coins }), priceOf(selectedProduct)]
                          .filter(Boolean)
                          .join(' · ')
                    : undefined
            }
            payDisabled={!selectedProduct || busy}
            payPending={purchase.isPending}
            onPay={handlePurchase}
        />
    );
}
