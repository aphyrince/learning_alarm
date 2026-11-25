import { View, Text, TouchableOpacity } from 'react-native';
import { X } from 'lucide-react-native';
import { router } from 'expo-router';
import { useUnstableNativeVariable } from 'nativewind';

interface Props {
    text: string;
    // 기본 동작(뒤로가기) 대신 실행할 닫기 동작
    onClose?: () => void;
}

export default function PageHeader({ text, onClose }: Props) {
    const foreground = useUnstableNativeVariable('--color-foreground');

    return (
        <View className='flex flex-row p-4'>
            <Text className='flex-1 text-foreground text-3xl font-semibold text-center'>
                {text}
            </Text>
            <TouchableOpacity onPress={onClose ?? (() => router.back())}>
                <X size={32} color={foreground} />
            </TouchableOpacity>
        </View>
    );
}
