import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

const PRESSED_SCALE = 0.96;
const spring = { damping: 18, stiffness: 320 };

interface Props extends PressableProps {
    containerStyle?: StyleProp<ViewStyle>;
}

// 누르는 동안 살짝 작아지는 버튼. className은 안쪽 Pressable에 적용된다.
export default function PressableScale({ containerStyle, ...props }: Props) {
    const scale = useSharedValue(1);
    const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

    return (
        <Animated.View style={[containerStyle, animatedStyle]}>
            <Pressable
                accessibilityRole='button'
                {...props}
                onPressIn={() => scale.set(withSpring(PRESSED_SCALE, spring))}
                onPressOut={() => scale.set(withSpring(1, spring))}
            />
        </Animated.View>
    );
}
