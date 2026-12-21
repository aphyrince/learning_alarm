import { useRef, useState } from 'react';
import { Text } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import PageLayout from '@/shared/PageLayout';
import ChargeLayout from '@/features/coin/components/ChargeLayout';
import CoinProductCard from '@/features/coin/components/CoinProductCard';
import StoreChargeScreen from '@/features/coin/components/StoreChargeScreen';
import { usesStorePurchase } from '@/features/coin/purchase/purchaseLogic';
import { useFeatures } from '@/features/config/hooks/useFeatures';
import { useCoin } from '@/features/coin/hooks/useCoin';

function MockChargeScreen() {
    const { t } = useTranslation();
    const { balance, products, purchase } = useCoin({ products: true });
    const [selected, setSelected] = useState<string | null>(null);
    const [done, setDone] = useState(false);
    const mockEnabled = products.data?.some((product) => product.purchaseMode === 'mock') ?? false;
    // 결제가 실패해 다시 누르더라도 같은 요청으로 처리되도록 상품별로 유지한다.
    const requestId = useRef<{ productId: string; id: string } | null>(null);

    const handleSelect = (productId: string) => {
        setSelected(productId);
        setDone(false);
        purchase.reset();
    };

    const handlePurchase = async () => {
        if (!selected || purchase.isPending || !mockEnabled) return;
        if (requestId.current?.productId !== selected) {
            requestId.current = { productId: selected, id: randomUUID() };
        }
        try {
            await purchase.mutateAsync({ productId: selected, requestId: requestId.current.id });
            requestId.current = null;
            setDone(true);
        } catch (error) {
            console.error(error);
        }
    };

    const selectedProduct = products.data?.find((product) => product.productId === selected);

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
                    <Text className='text-foreground-secondary'>
                        {t(mockEnabled ? 'coin.mockNotice' : 'coin.chargeUnavailable')}
                    </Text>
                </>
            }
            products={products.data?.map((product) => (
                <CoinProductCard
                    key={product.productId}
                    coins={product.coins}
                    priceLabel={t(
                        product.purchaseMode === 'mock' ? 'coin.mockCharge' : 'coin.chargeDisabled',
                    )}
                    selected={selected === product.productId}
                    disabled={product.purchaseMode !== 'mock'}
                    onPress={() => handleSelect(product.productId)}
                />
            ))}
            footerNote={
                <>
                    {purchase.isError && (
                        <Text className='text-danger text-center'>{t('coin.chargeFailed')}</Text>
                    )}
                    {done && <Text className='text-success text-center'>{t('coin.chargeDone')}</Text>}
                </>
            }
            summary={
                selectedProduct ? t('coin.amount', { coins: selectedProduct.coins }) : undefined
            }
            payDisabled={!selected || !mockEnabled}
            payPending={purchase.isPending}
            onPay={handlePurchase}
        />
    );
}

// 서버가 스토어 결제 모드(sandbox/live)일 때만 스토어 결제 화면을 쓰고,
// 그 외에는 기존 테스트 충전 화면을 그대로 쓴다.
export default function CoinChargeScreen() {
    const { t } = useTranslation();
    const { features, isLoading } = useFeatures();

    if (isLoading) {
        return (
            <PageLayout title={t('coin.charge')}>
                <Text className='text-foreground-secondary'>{t('common.loading')}</Text>
            </PageLayout>
        );
    }
    return usesStorePurchase(features.purchases.mode) ? <StoreChargeScreen /> : <MockChargeScreen />;
}
