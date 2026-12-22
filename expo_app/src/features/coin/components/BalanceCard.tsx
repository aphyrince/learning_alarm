import { View } from 'react-native';
import { CircleLetterC, Plus } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import PressableScale from '@/shared/PressableScale';
import Text from '@/shared/Text';

interface Props {
    balance: number | undefined;
    isError?: boolean;
    onCharge?: () => void;
}

// 코인 상세·충전 화면에서 공통으로 쓰는 잔액 카드. onCharge를 주면 충전 버튼이 붙는다.
export default function BalanceCard({ balance, isError = false, onCharge }: Props) {
    const { t } = useTranslation();
    const onPrimary = useUnstableNativeVariable('--color-primary-foreground');
    const primary = useUnstableNativeVariable('--color-primary');
    return (
        <View className='bg-primary p-5 rounded-3xl gap-1'>
            <Text className='text-primary-foreground opacity-80'>{t('coin.balance')}</Text>
            <View className='flex flex-row flex-wrap items-center justify-between gap-3'>
                <View className='flex flex-row items-center gap-2'>
                    <CircleLetterC size={32} color={onPrimary} />
                    <Text className='text-primary-foreground text-4xl font-bold'>
                        {balance?.toLocaleString() ?? '-'}
                    </Text>
                </View>
                {onCharge && (
                    <PressableScale
                        accessibilityRole='button'
                        className='flex flex-row items-center gap-1 rounded-full bg-primary-foreground py-3 pl-4 pr-5'
                        onPress={onCharge}
                    >
                        <Plus size={18} color={primary} strokeWidth={3} />
                        <Text className='text-primary text-base font-bold'>
                            {t('coin.chargeAction')}
                        </Text>
                    </PressableScale>
                )}
            </View>
            {isError && (
                <Text className='text-primary-foreground'>{t('coin.balanceFailed')}</Text>
            )}
        </View>
    );
}
