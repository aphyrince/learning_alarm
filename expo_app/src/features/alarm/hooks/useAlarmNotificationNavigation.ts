import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { randomUUID } from 'expo-crypto';
import { router, useGlobalSearchParams, usePathname, useRootNavigationState } from 'expo-router';
import {
    getAlarmModule,
    usesNativeAlarm,
    type PendingNativeAlarm,
} from '../../../../modules/alarm-module/src';
import { useAlarms } from './useAlarms';
import { useAlarmStoreHydrated } from './useAlarmStoreHydrated';
import {
    completeOccurrence,
    isFinished,
    isSolving,
    listOccurrences,
    restoreOutcome,
    saveRinging,
    type ExecutionOccurrence,
} from '@/features/execution/occurrences';
import { silenceAlarm } from '@/features/execution/ringing';
import { useExecutionStore } from '@/features/execution/hooks/useExecutionStore';
import { useUser } from '@/features/user/hooks/useUser';
import type Alarm from '../types/Alarm';

function alarmIdOf(notification: Notifications.Notification): string | undefined {
    const alarmId = notification.request.content.data?.alarmId;
    return typeof alarmId === 'string' ? alarmId : undefined;
}

export function selectAlarmToRecover(pending: PendingNativeAlarm[], alarmIds: Set<string>) {
    return pending.find((alarm) => alarmIds.has(alarm.id));
}

// notification.date의 단위는 iOS에서 초, Android에서 밀리초이다.
const deliveredAtOf = ({ date }: Notifications.Notification) => (date > 1e11 ? date : date * 1000);

export function fallbackOccurrence(notification: Notifications.Notification, alarm: Alarm) {
    const delivered = deliveredAtOf(notification);
    if (!Number.isFinite(delivered) || delivered <= 0)
        throw new Error('Invalid notification date.');
    const nag = /:nag-(\d+)$/.exec(notification.request.identifier);
    const date = new Date(delivered - (nag ? Number(nag[1]) * 60_000 : 0));
    const [hour, minute] = alarm.time.split(':').map(Number);
    date.setHours(hour, minute, 0, 0);
    const triggeredAt = date.getTime();
    if (!Number.isFinite(triggeredAt)) throw new Error('Invalid alarm time.');
    return { occurrenceId: `local:${alarm.id}:${triggeredAt}`, triggeredAt };
}

const openSolving = ({ alarmId, occurrenceId }: ExecutionOccurrence) =>
    router.push({ pathname: '/execution/solving', params: { alarmId, occurrenceId } });

const openRinging = (
    alarmId: string,
    occurrenceId: string,
    triggeredAt: number,
    autoStart = false,
) =>
    router.push({
        pathname: '/execution/ringing',
        params: {
            alarmId,
            occurrenceId,
            triggeredAt: String(triggeredAt),
            ...(autoStart ? { autoStart: '1' } : {}),
        },
    });

// 아직 풀지 않은 알람이 있으면 알람 진행 화면으로 보낸다. 앱을 껐다 켜도 문제를 풀 때까지 되돌아온다.
export function useAlarmNotificationNavigation() {
    const ready = Boolean(useRootNavigationState()?.key);
    const pathname = usePathname();
    const { occurrenceId: activeOccurrenceId } = useGlobalSearchParams<{ occurrenceId?: string }>();
    const lastResponse = Notifications.useLastNotificationResponse();
    const { alarms } = useAlarms();
    const { data: user, isPending: userPending } = useUser();
    const userId = user?.id ?? '';
    const setOutcome = useExecutionStore((state) => state.setOutcome);
    const hydrated = useAlarmStoreHydrated();
    const [localVersion, setLocalVersion] = useState(0);
    // 이미 알람 진행 중이면 이어지는 알림이 와도 화면을 다시 열지 않는다.
    const executing = useRef(false);
    executing.current = pathname.startsWith('/execution');

    // 네이티브 알람을 쓸 수 없는 기기에서는 받은 알림을 발생 건으로 기록한다.
    useEffect(() => {
        if (!ready || !hydrated || !userId || usesNativeAlarm()) return;
        let active = true;
        const ingest = async (notification: Notifications.Notification) => {
            const alarm = alarms.find((item) => item.id === alarmIdOf(notification));
            if (!alarm) return;
            const { occurrenceId, triggeredAt } = fallbackOccurrence(notification, alarm);
            await saveRinging(occurrenceId, alarm, triggeredAt, randomUUID(), randomUUID());
            if (active) setLocalVersion((value) => value + 1);
        };
        const run = () => {
            void Notifications.getPresentedNotificationsAsync()
                .then((items) => Promise.all(items.map(ingest)))
                .catch(console.error);
        };
        const received = Notifications.addNotificationReceivedListener((notification) => {
            void ingest(notification).catch(console.error);
        });
        const appState = AppState.addEventListener('change', (state) => {
            if (state === 'active') run();
        });
        if (lastResponse) void ingest(lastResponse.notification).catch(console.error);
        run();
        return () => {
            active = false;
            received.remove();
            appState.remove();
        };
    }, [ready, hydrated, userId, alarms, lastResponse]);

    useEffect(() => {
        if (!ready || !hydrated || userPending) return;
        let native: ReturnType<typeof getAlarmModule> | undefined;
        try {
            if (usesNativeAlarm()) native = getAlarmModule();
        } catch (error) {
            console.error(error);
            return;
        }
        let active = true;
        let navigating = false;

        const findAlarm = (alarmId: string) => alarms.find((item) => item.id === alarmId);

        // 풀이는 끝났지만 앱이 종료되어 미처 끄지 못한 알람을 끄고, 아직 풀지 않은 알람만 돌려준다.
        const findUnsolved = async (records: Map<string, ExecutionOccurrence>) => {
            const unsolved: PendingNativeAlarm[] = [];
            for (const item of native ? await native.getRingingAlarms() : []) {
                const record = records.get(item.occurrenceId);
                if (!record || !isFinished(record)) {
                    unsolved.push(item);
                    continue;
                }
                await silenceAlarm({
                    alarmId: item.id,
                    occurrenceId: item.occurrenceId,
                    alarm: findAlarm(item.id),
                });
            }
            return unsolved;
        };

        const recover = async () => {
            const records = await listOccurrences(userId);
            const byOccurrence = new Map(records.map((record) => [record.occurrenceId, record]));
            const unsolved = await findUnsolved(byOccurrence);
            if (!active) return;

            if (executing.current) {
                const current = unsolved.find((item) => item.occurrenceId === activeOccurrenceId);
                if (current && pathname === '/execution/ringing') {
                    router.setParams({
                        autoStart: current.state === 'stopped' ? '1' : undefined,
                        audioError: current.audioError ? '1' : undefined,
                    });
                }
                return;
            }
            if (navigating) return;

            const alarm = selectAlarmToRecover(unsolved, new Set(alarms.map((item) => item.id)));
            if (alarm) {
                navigating = true;
                const record = byOccurrence.get(alarm.occurrenceId);
                if (record && isSolving(record)) openSolving(record);
                else
                    openRinging(
                        alarm.id,
                        alarm.occurrenceId,
                        alarm.triggeredAt,
                        alarm.state === 'stopped',
                    );
                return;
            }

            // 지워졌거나 로그아웃한 계정의 알람은 낼 문제가 없으므로 계산 문제로 끄게 한다.
            const orphan = unsolved[0];
            if (orphan) {
                navigating = true;
                router.push({
                    pathname: '/execution/arithmetic',
                    params: { alarmId: orphan.id, occurrenceId: orphan.occurrenceId },
                });
                return;
            }

            const localRinging =
                !native &&
                records.find(
                    (item) =>
                        ['ringing', 'stopped'].includes(item.state) &&
                        !item.dismissed &&
                        !item.silencedAt &&
                        findAlarm(item.alarmId),
                );
            if (localRinging) {
                navigating = true;
                openRinging(
                    localRinging.alarmId,
                    localRinging.occurrenceId,
                    localRinging.triggeredAt,
                );
                return;
            }

            const result = records.find(
                (item) =>
                    ['result_saved', 'completed'].includes(item.state) &&
                    item.result &&
                    !item.resultViewedAt,
            );
            if (result) {
                navigating = true;
                if (result.state === 'result_saved') await completeOccurrence(result.occurrenceId);
                if (!active) return;
                setOutcome(restoreOutcome(result));
                router.push({
                    pathname: '/execution/completed',
                    params: { occurrenceId: result.occurrenceId },
                });
                return;
            }

            const solving = records.find((item) => isSolving(item) && findAlarm(item.alarmId));
            if (solving) {
                navigating = true;
                openSolving(solving);
            }
        };

        const run = () => void recover().catch(console.error);
        const subscription = native?.addListener('onAlarmStateChanged', run);
        const appState = AppState.addEventListener('change', (state) => {
            if (state === 'active') run();
        });
        run();
        return () => {
            active = false;
            subscription?.remove();
            appState.remove();
        };
    }, [
        ready,
        hydrated,
        userPending,
        userId,
        alarms,
        pathname,
        activeOccurrenceId,
        localVersion,
        setOutcome,
    ]);
}
