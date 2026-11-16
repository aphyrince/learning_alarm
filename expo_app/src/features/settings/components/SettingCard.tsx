import { Text, TouchableOpacity } from 'react-native';
import { Href, router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';

interface Props {
    text: string;
    uri: Href;
}

export default function SettingCard({ text, uri }: Props) {
    const secondary = useUnstableNativeVariable('--color-secondary');

    return (
        <TouchableOpacity
            className='flex flex-row items-center py-6'
            onPress={() => router.push(uri)}
        >
            <Text className='flex-1 text-foreground text-lg'>{text}</Text>
            <ChevronRight size={16} color={secondary} />
        </TouchableOpacity>
    );
}
