import { useEffect, useRef } from 'react';
import * as Notifications from 'expo-notifications';
import { router, usePathname, useRootNavigationState } from 'expo-router';

function alarmIdOf(notification: Notifications.Notification): string | undefined {
    const alarmId = notification.request.content.data?.alarmId;
    return typeof alarmId === 'string' ? alarmId : undefined;
}

// 알람 알림을 누르거나, 앱이 열려 있을 때 알람이 울리면 울림 화면으로 이동한다.
export function useAlarmNotificationNavigation() {
    const ready = Boolean(useRootNavigationState()?.key);
    const pathname = usePathname();
    const lastResponse = Notifications.useLastNotificationResponse();
    const handled = useRef<string | null>(null);
    // 이미 알람 진행 중이면 이어지는 알림이 와도 화면을 다시 열지 않는다.
    const executing = useRef(false);
    executing.current = pathname.startsWith('/execution');

    const open = (alarmId: string) => {
        if (executing.current) return;
        router.push({ pathname: '/execution/ringing', params: { alarmId } });
    };

    useEffect(() => {
        if (!ready || !lastResponse) return;

        const key = `${lastResponse.notification.request.identifier}:${lastResponse.notification.date}`;
        const alarmId = alarmIdOf(lastResponse.notification);
        if (!alarmId || handled.current === key) return;

        handled.current = key;
        open(alarmId);
    }, [ready, lastResponse]);

    useEffect(() => {
        if (!ready) return;

        const subscription = Notifications.addNotificationReceivedListener((notification) => {
            const alarmId = alarmIdOf(notification);
            if (alarmId) open(alarmId);
        });

        return () => subscription.remove();
    }, [ready]);
}
