import { useEffect, useRef, useState } from 'react';
import { useUser } from '@/features/user/hooks/useUser';
import { useSettingStore } from '@/features/settings/hooks/useSettingStore';
import { useAlarmStore } from './useAlarmStore';
import {
    cancelAllAlarmNotifications,
    ensureNotificationPermission,
    findFiredOneShotAlarms,
    setupNotifications,
    syncNotifications,
} from '../notifications/scheduler';
import type Alarm from '../types/Alarm';

const noAlarms: Alarm[] = [];

function useHydrated() {
    const [hydrated, setHydrated] = useState(() => useAlarmStore.persist.hasHydrated());

    useEffect(() => {
        if (useAlarmStore.persist.hasHydrated()) setHydrated(true);
        return useAlarmStore.persist.onFinishHydration(() => setHydrated(true));
    }, []);

    return hydrated;
}

// 저장된 알람 목록과 예약된 알림을 일치시킨다. 앱 최상단에서 한 번만 사용한다.
// 알람·로그인 사용자·알림 설정이 바뀔 때마다 다시 예약한다.
export function useAlarmNotificationSync() {
    const hydrated = useHydrated();
    const { data: user, isPending } = useUser();
    const userId = user?.id ?? '';
    const alarms = useAlarmStore((state) => state.alarmsByUser[userId] ?? noAlarms);
    const notificationsEnabled = useSettingStore((state) => state.notificationsEnabled);
    const reconciledUser = useRef<string | null>(null);

    useEffect(() => {
        setupNotifications().catch(console.error);
    }, []);

    useEffect(() => {
        // 저장소나 사용자 정보를 읽기 전에 동기화하면 예약된 알림이 모두 지워진다.
        if (!hydrated || isPending) return;

        const run = async () => {
            if (!userId || !notificationsEnabled) {
                reconciledUser.current = null;
                await cancelAllAlarmNotifications();
                return;
            }
            if (!(await ensureNotificationPermission())) return;

            // 앱을 켠 직후 한 번만, 이미 울린 한 번짜리 알람을 끈다.
            // 끈 알람이 있으면 알람 목록이 바뀌어 effect가 다시 실행되므로 그때 동기화한다.
            if (reconciledUser.current !== userId) {
                reconciledUser.current = userId;
                const fired = await findFiredOneShotAlarms(alarms);
                const { toggleAlarm } = useAlarmStore.getState();
                for (const id of fired) toggleAlarm(userId, id);
                if (fired.length > 0) return;
            }

            await syncNotifications(alarms);
        };

        run().catch(console.error);
    }, [hydrated, isPending, userId, alarms, notificationsEnabled]);
}
