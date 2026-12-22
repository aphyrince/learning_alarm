import {
    useAnimatedStyle,
    useSharedValue,
    withRepeat,
    withSequence,
    withTiming,
} from 'react-native-reanimated';

const DISTANCE = 10;
const step = { duration: 50 };

// 틀린 입력을 알리는 좌우 흔들림.
export function useShake() {
    const offset = useSharedValue(0);
    const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));

    const shake = () =>
        offset.set(
            withSequence(
                withRepeat(
                    withSequence(withTiming(-DISTANCE, step), withTiming(DISTANCE, step)),
                    3,
                ),
                withTiming(0, step),
            ),
        );

    return { shake, shakeStyle };
}
