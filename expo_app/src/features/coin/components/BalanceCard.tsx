import { Text, View } from 'react-native';
import type { ReactNode } from 'react';
import { CircleLetterC } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { useTranslation } from '@/features/settings/hooks/useTranslation';

interface Props {
    balance: number | undefined;
    isError?: boolean;
    children?: ReactNode;
}

// 코인 상세·충전 화면에서 공통으로 쓰는 잔액 카드.
export default function BalanceCard({ balance, isError = false, children }: Props) {
    const { t } = useTranslation();
    const onPrimary = useUnstableNativeVariable('--color-primary-foreground');
    return (
        <View className='bg-primary p-5 rounded-3xl gap-4'>
            <View className='gap-1'>
                <Text className='text-primary-foreground opacity-80'>{t('coin.balance')}</Text>
                <View className='flex flex-row items-center gap-2'>
                    <CircleLetterC size={32} color={onPrimary} />
                    <Text className='text-primary-foreground text-4xl font-bold'>
                        {balance?.toLocaleString() ?? '-'}
                    </Text>
                </View>
                {isError && (
                    <Text className='text-primary-foreground'>{t('coin.balanceFailed')}</Text>
                )}
            </View>
            {children}
        </View>
    );
}
