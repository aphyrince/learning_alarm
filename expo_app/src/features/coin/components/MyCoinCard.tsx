import { TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { CircleLetterC } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import { useCoinBalance } from '../hooks/useCoin';
import Text from '@/shared/Text';

export default function MyCoinCard() {
    const { t } = useTranslation();
    const primary = useUnstableNativeVariable('--color-primary');
    const { data: balance } = useCoinBalance();

    return (
        <TouchableOpacity
            className='flex flex-row items-center gap-2 py-2'
            onPress={() => router.push('/coin/detail')}
        >
            <Text className='text-foreground flex-1 text-xl'>{t('coin.mine')}</Text>
            <CircleLetterC size={20} color={primary} />
            <Text className='text-foreground text-xl'>{balance ?? '-'}</Text>
        </TouchableOpacity>
    );
}
