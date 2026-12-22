import type { ComponentProps } from 'react';
import { Host } from '@expo/ui';
import { useColorScheme, useUnstableNativeVariable } from 'nativewind';

// SwiftUI·Jetpack Compose 컴포넌트를 앱 테마 색으로 그리는 컨테이너.
export default function NativeHost(props: ComponentProps<typeof Host>) {
    const { colorScheme } = useColorScheme();
    const primary = useUnstableNativeVariable('--color-primary');

    return <Host colorScheme={colorScheme} seedColor={primary} {...props} />;
}
