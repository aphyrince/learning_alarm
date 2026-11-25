import { Text, TouchableOpacity } from 'react-native';
import ThemedSwitch from '@/shared/ThemedSwitch';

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
            <ThemedSwitch value={selected} onValueChange={onPress} />
        </TouchableOpacity>
    );
}
