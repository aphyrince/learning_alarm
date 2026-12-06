import { useRef, useState } from 'react';
import { Platform, ScrollView, Text, TouchableOpacity } from 'react-native';
import PageHeader from '@/shared/PageHeader';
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
                message: credit.replayed
                    ? '이미 처리된 결제입니다. 잔액을 갱신했습니다.'
                    : '충전이 완료되었습니다.',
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
        <PageLayout>
            <PageHeader text='코인 충전' />
            <BalanceCard balance={balance.data} isError={balance.isError} />

            <Text className='text-foreground text-xl'>구매 상품</Text>
            {products.isPending && <Text className='text-foreground-secondary'>불러오는 중...</Text>}
            {products.isError && <Text className='text-danger'>상품을 불러오지 못했습니다.</Text>}
            {products.isSuccess && available.length === 0 && (
                <Text className='text-foreground-secondary'>
                    이 기기에서 구매할 수 있는 상품이 없습니다.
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
                                코인 {product.coins}개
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
                    완료되지 않은 결제를 확인하는 중입니다...
                </Text>
            )}
            {recovery.isSuccess && recovery.data > 0 && (
                <Text className='text-success'>
                    이전에 완료되지 않은 결제 {recovery.data}건을 반영했습니다.
                </Text>
            )}
            {outcome && (
                <Text className={outcome.kind === 'success' ? 'text-success' : 'text-danger'}>
                    {outcome.message}
                </Text>
            )}
            {purchase.isPending && (
                <Text className='text-foreground-secondary'>
                    결제를 처리하는 중입니다. 앱을 닫지 말고 기다려 주세요.
                </Text>
            )}
            <ConFirmButton
                isPending={purchase.isPending}
                disabled={!selectedProduct || busy}
                text='결제하기'
                onPress={handlePurchase}
            />
        </PageLayout>
    );
}
