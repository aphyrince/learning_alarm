import '@/global.css';
import QueryProvider from '@/providers/QueryProvider';
import ThemeProvider from '@/providers/ThemeProvider';
import { Stack } from 'expo-router';
import { useAlarmNotificationSync } from '@/features/alarm/hooks/useAlarmNotificationSync';
import { useAlarmNotificationNavigation } from '@/features/alarm/hooks/useAlarmNotificationNavigation';
import { usePreparationReadyNotifier } from '@/features/alarm/hooks/usePreparationReadyNotifier';
import { usePushRegistration } from '@/features/push/usePushRegistration';

// QueryProvider 안쪽에서 사용자 정보를 읽을 수 있도록 별도 컴포넌트로 둔다.
function AlarmNotificationSync() {
    useAlarmNotificationSync();
    useAlarmNotificationNavigation();
    usePreparationReadyNotifier();
    usePushRegistration();
    return null;
}

const fullScreen = { headerShown: false } as const;

export default function RootLayout() {
    return (
        <QueryProvider>
            <ThemeProvider>
                <AlarmNotificationSync />
                {/* 제목은 각 화면의 PageLayout이 정한다. */}
                <Stack
                    screenOptions={{
                        title: '',
                        headerShadowVisible: false,
                        headerBackButtonDisplayMode: 'minimal',
                    }}
                >
                    <Stack.Screen name='(tabs)' options={fullScreen} />
                    <Stack.Screen name='execution/ringing' options={fullScreen} />
                    <Stack.Screen name='execution/solving' options={fullScreen} />
                    <Stack.Screen name='execution/arithmetic' options={fullScreen} />
                </Stack>
            </ThemeProvider>
        </QueryProvider>
    );
}
