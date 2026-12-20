import { useRef, useState } from 'react';
import { ScrollView, Text, TouchableOpacity } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import PageLayout from '@/shared/PageLayout';
import BalanceCard from '@/features/coin/components/BalanceCard';
import StoreChargeScreen from '@/features/coin/components/StoreChargeScreen';
import { usesStorePurchase } from '@/features/coin/purchase/purchaseLogic';
import { useFeatures } from '@/features/config/hooks/useFeatures';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import { useCoin } from '@/features/coin/hooks/useCoin';
import cn from '@/lib/utils/cn';

function MockChargeScreen() {
    const { t } = useTranslation();
    const { balance, products, purchase } = useCoin();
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

    return (
        <PageLayout title={t('coin.charge')}>
            <BalanceCard balance={balance.data} isError={balance.isError} />

            <Text className='text-foreground text-xl'>{t('coin.products')}</Text>
            {products.isPending && <Text className='text-foreground-secondary'>{t('common.loading')}</Text>}
            {products.isError && <Text className='text-danger'>{t('coin.productsFailed')}</Text>}
            <ScrollView contentContainerClassName='gap-4' className='flex-grow-0'>
                {products.data?.map((product) => (
                    <TouchableOpacity
                        key={product.productId}
                        className={cn(
                            'flex flex-row items-center p-4 rounded-2xl border-2 bg-surface',
                            selected === product.productId ? 'border-primary' : 'border-surface',
                        )}
                        onPress={() => handleSelect(product.productId)}
                    >
                        <Text className='flex-1 text-foreground text-xl'>{t('coin.amount', { coins: product.coins })}</Text>
                        <Text className='text-foreground text-xl'>
                            {t(product.purchaseMode === 'mock' ? 'coin.mockCharge' : 'coin.chargeDisabled')}
                        </Text>
                    </TouchableOpacity>
                ))}
            </ScrollView>

            <Text className='text-foreground-secondary'>
                {t(mockEnabled ? 'coin.mockNotice' : 'coin.chargeUnavailable')}
            </Text>
            {purchase.isError && <Text className='text-danger'>{t('coin.chargeFailed')}</Text>}
            {done && <Text className='text-success'>{t('coin.chargeDone')}</Text>}
            <ConFirmButton
                isPending={purchase.isPending}
                disabled={!selected || !mockEnabled}
                text={t('coin.pay')}
                onPress={handlePurchase}
            />
        </PageLayout>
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
