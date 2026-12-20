import type { PropsWithChildren } from 'react';
import Animated, { FadeInUp, FadeOutUp, LinearTransition } from 'react-native-reanimated';

// 조건에 따라 나타나고 사라지는 영역을 부드럽게 보여 준다.
export default function Reveal({ visible, children }: PropsWithChildren<{ visible: boolean }>) {
    if (!visible) return null;
    return (
        <Animated.View
            entering={FadeInUp.duration(200)}
            exiting={FadeOutUp.duration(150)}
            layout={LinearTransition}
        >
            {children}
        </Animated.View>
    );
}
