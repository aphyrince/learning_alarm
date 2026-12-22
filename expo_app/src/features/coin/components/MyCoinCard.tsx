import { TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight, CircleLetterC } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import { useCoinBalance } from '../hooks/useCoin';
import Text from '@/shared/Text';

export default function MyCoinCard() {
    const { t } = useTranslation();
    const primary = useUnstableNativeVariable('--color-primary');
    const secondary = useUnstableNativeVariable('--color-foreground-secondary');
    const { data: balance } = useCoinBalance();

    return (
        <TouchableOpacity
            className='flex-row items-center gap-2 bg-background rounded-2xl px-4 py-4'
            accessibilityRole='button'
            onPress={() => router.push('/coin/detail')}
        >
            <CircleLetterC size={20} color={primary} />
            <Text className='text-foreground-secondary flex-1 text-base'>{t('coin.mine')}</Text>
            <Text className='text-foreground text-xl font-bold'>
                {balance?.toLocaleString() ?? '-'}
            </Text>
            <ChevronRight size={16} color={secondary} />
        </TouchableOpacity>
    );
}
