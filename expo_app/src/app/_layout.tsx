import '@/global.css';
import QueryProvider from '@/providers/QueryProvider';
import ThemeProvider from '@/providers/ThemeProvider';
import { Stack } from 'expo-router';

export default function RootLayout() {
    return (
        <QueryProvider>
            <ThemeProvider>
                <Stack screenOptions={{ headerShown: false }} />;
            </ThemeProvider>
        </QueryProvider>
    );
}
