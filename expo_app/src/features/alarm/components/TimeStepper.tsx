import { Text, TouchableOpacity, View } from 'react-native';
import { Minus, Plus } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { formatTime, parseTime, toTimeString } from '../utils/time';

interface Props {
    value: string; // 07:30
    onChange: (time: string) => void;
}

interface StepperProps {
    label: string;
    value: number;
    max: number;
    onChange: (value: number) => void;
}

// 0 ~ max 범위에서 한 바퀴 돌며 증감한다.
function Stepper({ label, value, max, onChange }: StepperProps) {
    const foreground = useUnstableNativeVariable('--color-foreground');
    const step = (delta: number) => onChange((value + delta + max + 1) % (max + 1));

    return (
        <View className='flex-row items-center gap-2'>
            <View className='items-center gap-2'>
                <TouchableOpacity className='p-3 rounded-full bg-surface' onPress={() => step(1)}>
                    <Plus size={20} color={foreground} />
                </TouchableOpacity>
                <Text className='text-foreground text-4xl font-bold'>
                    {String(value).padStart(2, '0')}
                </Text>
                <TouchableOpacity className='p-3 rounded-full bg-surface' onPress={() => step(-1)}>
                    <Minus size={20} color={foreground} />
                </TouchableOpacity>
            </View>
            <Text className='text-foreground-secondary'>{label}</Text>
        </View>
    );
}

// 별도 날짜 선택 라이브러리 없이 시·분을 올리고 내려 설정한다.
export default function TimeStepper({ value, onChange }: Props) {
    const time = parseTime(value);
    const { period } = formatTime(value);

    return (
        <View className='flex flex-row items-center justify-center gap-6 py-2'>
            <Text className='text-foreground-secondary text-xl'>{period}</Text>
            <Stepper
                label='시'
                value={time.hour}
                max={23}
                onChange={(hour) => onChange(toTimeString({ ...time, hour }))}
            />
            <Text className='text-foreground text-4xl font-bold'>:</Text>
            <Stepper
                label='분'
                value={time.minute}
                max={59}
                onChange={(minute) => onChange(toTimeString({ ...time, minute }))}
            />
        </View>
    );
}
