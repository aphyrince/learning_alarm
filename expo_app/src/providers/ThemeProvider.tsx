import { PropsWithChildren, useEffect } from 'react';
import { View } from 'react-native';
import { DarkTheme, DefaultTheme, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import { useColorScheme } from 'nativewind';
import { palettes, themes } from '@/constants/theme';
import { useSettingStore } from '@/features/settings/hooks/useSettingStore';

function toNavigationTheme(base: typeof DefaultTheme, palette: typeof palettes.light) {
    return {
        ...base,
        colors: {
            ...base.colors,
            primary: palette['--color-primary'],
            background: palette['--color-background'],
            card: palette['--color-background'],
            text: palette['--color-foreground'],
            border: palette['--color-border'],
        },
    };
}

// 네이티브 헤더와 탭, 화면 전환 배경도 앱 테마를 따르게 한다.
const navigationThemes = {
    light: toNavigationTheme(DefaultTheme, palettes.light),
    dark: toNavigationTheme(DarkTheme, palettes.dark),
};

export default function ThemeProvider({ children }: PropsWithChildren) {
    const themeMode = useSettingStore((s) => s.theme);
    const fontSize = useSettingStore((s) => s.fontSize);
    const { colorScheme, setColorScheme } = useColorScheme();

    useEffect(() => {
        setColorScheme(themeMode);
    }, [themeMode, setColorScheme]);

    const scheme = colorScheme === 'dark' ? 'dark' : 'light';

    return (
        <NavigationThemeProvider value={navigationThemes[scheme]}>
            <View style={[{ flex: 1 }, themes[scheme][fontSize]]}>{children}</View>
        </NavigationThemeProvider>
    );
}
