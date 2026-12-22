import { View } from 'react-native';
import { CircleCheck, CircleLetterC } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import PressableScale from '@/shared/PressableScale';
import Text from '@/shared/Text';
import cn from '@/lib/utils/cn';

interface Props {
    coins: number;
    // 스토어 가격이나 '테스트 충전' 같은 안내. 없으면 비워 둔다.
    priceLabel: string;
    selected: boolean;
    disabled?: boolean;
    onPress: () => void;
}

// 코인 충전 화면의 상품 타일. 두 개씩 나란히 놓는다.
export default function CoinProductCard({
    coins,
    priceLabel,
    selected,
    disabled = false,
    onPress,
}: Props) {
    const { t } = useTranslation();
    const primary = useUnstableNativeVariable('--color-primary');

    return (
        <PressableScale
            containerStyle={{ flexBasis: '47%', flexGrow: 1 }}
            className={cn(
                'p-4 gap-3 rounded-2xl border-2 bg-surface',
                selected ? 'border-primary' : 'border-surface',
                disabled && 'opacity-50',
            )}
            accessibilityRole='radio'
            accessibilityState={{ selected, disabled }}
            accessibilityLabel={`${t('coin.amount', { coins })} ${priceLabel}`}
            disabled={disabled}
            onPress={onPress}
        >
            <View className='flex flex-row items-center justify-between'>
                <View className='size-10 rounded-full bg-background items-center justify-center'>
                    <CircleLetterC size={22} color={primary} />
                </View>
                {selected && <CircleCheck size={22} color={primary} />}
            </View>
            <Text className='text-foreground text-2xl font-bold'>{coins.toLocaleString()}</Text>
            <Text className='text-foreground-secondary'>{t('coin.unit')}</Text>
            <View className={cn('rounded-full py-2 items-center', selected ? 'bg-primary' : 'bg-background')}>
                <Text
                    className={cn(
                        'font-semibold',
                        selected ? 'text-primary-foreground' : 'text-foreground',
                    )}
                    numberOfLines={1}
                >
                    {priceLabel || '-'}
                </Text>
            </View>
        </PressableScale>
    );
}
