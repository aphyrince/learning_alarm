import { useEffect } from 'react';
import { View } from 'react-native';
import { AlarmClock } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import Animated, {
    Easing,
    interpolate,
    useAnimatedStyle,
    useSharedValue,
    withDelay,
    withRepeat,
    withSequence,
    withTiming,
} from 'react-native-reanimated';

const SIZE = 144;
const TILT_DEGREES = 14;

// 알람이 울리는 동안 흔들리는 시계와 퍼져 나가는 원.
export default function RingingBell() {
    const primary = useUnstableNativeVariable('--color-primary');
    const pulse = useSharedValue(0);
    const tilt = useSharedValue(0);

    useEffect(() => {
        pulse.set(
            withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1),
        );
        const swing = withSequence(
            withTiming(-TILT_DEGREES, { duration: 70 }),
            withTiming(TILT_DEGREES, { duration: 70 }),
        );
        tilt.set(
            withRepeat(
                withSequence(
                    withRepeat(swing, 5),
                    withTiming(0, { duration: 70 }),
                    withDelay(600, withTiming(0, { duration: 1 })),
                ),
                -1,
            ),
        );
    }, [pulse, tilt]);

    const pulseStyle = useAnimatedStyle(() => ({
        opacity: interpolate(pulse.get(), [0, 1], [0.35, 0]),
        transform: [{ scale: interpolate(pulse.get(), [0, 1], [0.9, 1.7]) }],
    }));
    const tiltStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${tilt.get()}deg` }] }));

    return (
        <View className='items-center justify-center' style={{ width: SIZE, height: SIZE }}>
            <Animated.View
                style={[
                    {
                        position: 'absolute',
                        width: SIZE,
                        height: SIZE,
                        borderRadius: SIZE / 2,
                        backgroundColor: primary,
                    },
                    pulseStyle,
                ]}
            />
            <View className='size-32 items-center justify-center rounded-full bg-surface'>
                <Animated.View style={tiltStyle}>
                    <AlarmClock size={64} color={primary} />
                </Animated.View>
            </View>
        </View>
    );
}
