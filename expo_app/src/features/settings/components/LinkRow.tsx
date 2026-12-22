import { Linking, TouchableOpacity } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import Text from '@/shared/Text';

interface Props {
    text: string;
    // 값이 없으면 비활성화한다.
    url: string | undefined;
}

// 외부 웹 페이지나 스토어로 이동하는 행.
export default function LinkRow({ text, url }: Props) {
    const secondary = useUnstableNativeVariable('--color-secondary');

    return (
        <TouchableOpacity
            className='flex flex-row items-center py-6 disabled:opacity-40'
            disabled={!url}
            onPress={() => {
                if (url) void Linking.openURL(url).catch(console.error);
            }}
        >
            <Text className='flex-1 text-foreground text-lg'>{text}</Text>
            <ChevronRight size={16} color={secondary} />
        </TouchableOpacity>
    );
}
