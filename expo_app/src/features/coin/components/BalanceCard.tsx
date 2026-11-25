import { Text, View } from 'react-native';
import type { ReactNode } from 'react';

interface Props {
    balance: number | undefined;
    isError?: boolean;
    children?: ReactNode;
}

// 코인 상세·충전 화면에서 공통으로 쓰는 잔액 카드.
export default function BalanceCard({ balance, isError = false, children }: Props) {
    return (
        <View className='bg-surface p-4 rounded-2xl gap-4'>
            <View className='gap-2'>
                <Text className='text-foreground-secondary'>현재 잔액</Text>
                <Text className='text-foreground text-3xl font-bold'>{balance ?? '-'}</Text>
                {isError && <Text className='text-danger'>잔액을 불러오지 못했습니다.</Text>}
            </View>
            {children}
        </View>
    );
}
