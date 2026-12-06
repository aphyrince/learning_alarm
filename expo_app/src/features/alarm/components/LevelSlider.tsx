import { useRef, useState } from 'react';
import { GestureResponderEvent, Text, TouchableOpacity, View } from 'react-native';
import { Minus, Plus } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';

interface Props {
    label: string;
    value: number; // 0 ~ 100
    onChange: (value: number) => void;
    step?: number;
}

const clamp = (value: number) => Math.min(100, Math.max(0, value));

// 별도 라이브러리 없이 터치로 조절하는 0~100 슬라이더. 접근성을 위해 -/+ 버튼도 둔다.
export default function LevelSlider({ label, value, onChange, step = 10 }: Props) {
    const foreground = useUnstableNativeVariable('--color-foreground');
    const [width, setWidth] = useState(0);
    const widthRef = useRef(0);

    const update = (event: GestureResponderEvent) => {
        if (widthRef.current <= 0) return;
        const ratio = event.nativeEvent.locationX / widthRef.current;
        onChange(clamp(Math.round((ratio * 100) / 5) * 5));
    };

    return (
        <View className='gap-2'>
            <View className='flex flex-row items-center justify-between'>
                <Text className='text-foreground'>{label}</Text>
                <Text className='text-foreground font-bold'>{value === 0 ? '꺼짐' : `${value}%`}</Text>
            </View>
            <View className='flex flex-row items-center gap-3'>
                <TouchableOpacity
                    className='p-2 rounded-full bg-surface'
                    accessibilityLabel={`${label} 줄이기`}
                    onPress={() => onChange(clamp(value - step))}
                >
                    <Minus size={18} color={foreground} />
                </TouchableOpacity>
                <View
                    className='flex-1 justify-center'
                    style={{ height: 40 }}
                    onLayout={(event) => {
                        widthRef.current = event.nativeEvent.layout.width;
                        setWidth(event.nativeEvent.layout.width);
                    }}
                    onStartShouldSetResponder={() => true}
                    onMoveShouldSetResponder={() => true}
                    onResponderGrant={update}
                    onResponderMove={update}
                    onResponderTerminationRequest={() => false}
                    accessibilityRole='adjustable'
                    accessibilityLabel={label}
                    accessibilityValue={{ min: 0, max: 100, now: value }}
                >
                    <View pointerEvents='none' className='h-2 rounded-full bg-border'>
                        <View className='h-2 rounded-full bg-primary' style={{ width: `${value}%` }} />
                    </View>
                    <View
                        pointerEvents='none'
                        className='absolute w-6 h-6 rounded-full bg-primary'
                        style={{ left: Math.max(0, (width * value) / 100 - 12) }}
                    />
                </View>
                <TouchableOpacity
                    className='p-2 rounded-full bg-surface'
                    accessibilityLabel={`${label} 높이기`}
                    onPress={() => onChange(clamp(value + step))}
                >
                    <Plus size={18} color={foreground} />
                </TouchableOpacity>
            </View>
        </View>
    );
}
