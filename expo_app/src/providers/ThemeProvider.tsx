import { PropsWithChildren } from 'react';
import { View } from 'react-native';
import { useColorScheme } from 'nativewind';
import { themes } from '@/constants/theme';

export default function ThemeProvider({ children }: PropsWithChildren) {
    const { colorScheme } = useColorScheme();

    const theme = colorScheme === 'dark' ? themes.dark : themes.light;

    return <View style={[{ flex: 1 }, theme]}>{children}</View>;
}
