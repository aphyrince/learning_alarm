import { useRef, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import PageHeader from '@/shared/PageHeader';
import PageLayout from '@/shared/PageLayout';
import BalanceCard from '@/features/coin/components/BalanceCard';
import StoreChargeScreen from '@/features/coin/components/StoreChargeScreen';
import { usesStorePurchase } from '@/features/coin/purchase/purchaseLogic';
import { useFeatures } from '@/features/config/hooks/useFeatures';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import { useCoin } from '@/features/coin/hooks/useCoin';
import cn from '@/lib/utils/cn';

function MockChargeScreen() {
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
        <PageLayout>
            <PageHeader text='코인 충전' />
            <BalanceCard balance={balance.data} isError={balance.isError} />

            <Text className='text-foreground text-xl'>구매 상품</Text>
            {products.isPending && <Text className='text-foreground-secondary'>불러오는 중...</Text>}
            {products.isError && <Text className='text-danger'>상품을 불러오지 못했습니다.</Text>}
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
                        <Text className='flex-1 text-foreground text-xl'>코인 {product.coins}개</Text>
                        <Text className='text-foreground text-xl'>
                            {product.purchaseMode === 'mock' ? '테스트 충전' : '충전 불가'}
                        </Text>
                    </TouchableOpacity>
                ))}
            </ScrollView>

            <Text className='text-foreground-secondary'>
                {mockEnabled
                    ? '개발용 테스트 충전입니다. 실제 금액은 청구되지 않습니다.'
                    : '현재 코인 충전을 사용할 수 없습니다.'}
            </Text>
            {purchase.isError && <Text className='text-danger'>충전에 실패했습니다.</Text>}
            {done && <Text className='text-success'>충전이 완료되었습니다.</Text>}
            <ConFirmButton
                isPending={purchase.isPending}
                disabled={!selected || !mockEnabled}
                text='결제하기'
                onPress={handlePurchase}
            />
        </PageLayout>
    );
}

// 서버가 스토어 결제 모드(sandbox/live)일 때만 스토어 결제 화면을 쓰고,
// 그 외에는 기존 테스트 충전 화면을 그대로 쓴다.
export default function CoinChargeScreen() {
    const { features, isLoading } = useFeatures();

    if (isLoading) {
        return (
            <PageLayout>
                <PageHeader text='코인 충전' />
                <Text className='text-foreground-secondary'>불러오는 중...</Text>
            </PageLayout>
        );
    }
    return usesStorePurchase(features.purchases.mode) ? <StoreChargeScreen /> : <MockChargeScreen />;
}
