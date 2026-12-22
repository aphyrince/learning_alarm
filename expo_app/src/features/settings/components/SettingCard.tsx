import { TouchableOpacity, View } from 'react-native';
import { Href, router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import Text from '@/shared/Text';

interface Props {
    text: string;
    uri: Href;
    // 읽지 않은 항목 수. 0이면 표시하지 않는다.
    badge?: number;
}

export default function SettingCard({ text, uri, badge = 0 }: Props) {
    const secondary = useUnstableNativeVariable('--color-secondary');

    return (
        <TouchableOpacity
            className='flex flex-row items-center py-6'
            onPress={() => router.push(uri)}
        >
            <Text className='flex-1 text-foreground text-lg'>{text}</Text>
            {badge > 0 && (
                <View className='mr-2 min-w-6 h-6 px-2 rounded-full bg-danger items-center justify-center'>
                    <Text className='text-white text-xs font-bold'>
                        {badge > 99 ? '99+' : badge}
                    </Text>
                </View>
            )}
            <ChevronRight size={16} color={secondary} />
        </TouchableOpacity>
    );
}
