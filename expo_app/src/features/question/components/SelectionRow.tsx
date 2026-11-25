import { Text, TouchableOpacity } from 'react-native';
import cn from '@/lib/utils/cn';

interface Props {
    label: string;
    selected?: boolean;
    // 결과 화면에서 정답/오답 표시
    state?: 'correct' | 'wrong';
    disabled?: boolean;
    onPress?: () => void;
}

export default function SelectionRow({ label, selected, state, disabled, onPress }: Props) {
    return (
        <TouchableOpacity
            className={cn(
                'p-4 rounded-2xl border-2 bg-surface border-surface',
                selected && 'border-primary',
                state === 'correct' && 'border-success',
                state === 'wrong' && 'border-danger',
            )}
            disabled={disabled}
            onPress={onPress}
        >
            <Text className='text-foreground text-lg'>{label}</Text>
        </TouchableOpacity>
    );
}
