import { View, Text, TouchableOpacity } from 'react-native';
import { X } from 'lucide-react-native';
import { router } from 'expo-router';
import { useUnstableNativeVariable } from 'nativewind';

interface Props {
    text: string;
}

export default function PageHeader({ text }: Props) {
    const foreground = useUnstableNativeVariable('--color-foreground');

    return (
        <View className='flex flex-row p-4'>
            <Text className='flex-1 text-foreground text-3xl font-semibold text-center'>
                {text}
            </Text>
            <TouchableOpacity onPress={() => router.back()}>
                <X size={32} color={foreground} />
            </TouchableOpacity>
        </View>
    );
}
