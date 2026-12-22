import { Pressable } from 'react-native';
import { X } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { useTranslation } from '@/features/settings/hooks/useTranslation';

export default function HeaderCloseButton({ onPress }: { onPress: () => void }) {
    const { t } = useTranslation();
    const foreground = useUnstableNativeVariable('--color-foreground');

    return (
        <Pressable
            className='p-1'
            hitSlop={8}
            accessibilityRole='button'
            accessibilityLabel={t('common.close')}
            onPress={onPress}
        >
            <X size={24} color={foreground} />
        </Pressable>
    );
}
