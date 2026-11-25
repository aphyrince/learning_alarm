import '@/global.css';
import QueryProvider from '@/providers/QueryProvider';
import ThemeProvider from '@/providers/ThemeProvider';
import { Stack } from 'expo-router';
import { useAlarmNotificationSync } from '@/features/alarm/hooks/useAlarmNotificationSync';
import { useAlarmNotificationNavigation } from '@/features/alarm/hooks/useAlarmNotificationNavigation';

// QueryProvider 안쪽에서 사용자 정보를 읽을 수 있도록 별도 컴포넌트로 둔다.
function AlarmNotificationSync() {
    useAlarmNotificationSync();
    useAlarmNotificationNavigation();
    return null;
}

export default function RootLayout() {
    return (
        <QueryProvider>
            <ThemeProvider>
                <AlarmNotificationSync />
                <Stack screenOptions={{ headerShown: false }} />
            </ThemeProvider>
        </QueryProvider>
    );
}
