import { Text, TouchableOpacity, View } from 'react-native';
import cn from '@/lib/utils/cn';

interface Props {
    label: string;
    selected: boolean;
    onPress: () => void;
}

// 여러 선택지 중 하나를 고르는 설정 행.
export default function OptionRow({ label, selected, onPress }: Props) {
    return (
        <TouchableOpacity className='flex flex-row p-4 items-center' onPress={onPress}>
            <Text className='text-foreground flex-1 text-2xl'>{label}</Text>
            <View
                className={cn(
                    'size-12 rounded-full border-2 border-border items-center justify-center',
                    selected && 'bg-primary',
                )}
            >
                <View className='size-6 rounded-full bg-border' />
            </View>
        </TouchableOpacity>
    );
}
