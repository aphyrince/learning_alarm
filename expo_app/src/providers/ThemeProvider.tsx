import { PropsWithChildren, useEffect } from 'react';
import { View } from 'react-native';
import { useColorScheme } from 'nativewind';
import { themes } from '@/constants/theme';
import { useSettingStore } from '@/features/settings/hooks/useSettingStore';

export default function ThemeProvider({ children }: PropsWithChildren) {
    const themeMode = useSettingStore((s) => s.theme);
    const { colorScheme, setColorScheme } = useColorScheme();

    useEffect(() => {
        setColorScheme(themeMode);
    }, [themeMode, setColorScheme]);

    const theme = colorScheme === 'dark' ? themes.dark : themes.light;

    return <View style={[{ flex: 1 }, theme]}>{children}</View>;
}
