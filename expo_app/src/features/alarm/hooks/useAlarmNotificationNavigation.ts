import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { randomUUID } from 'expo-crypto';
import { router, useGlobalSearchParams, usePathname, useRootNavigationState } from 'expo-router';
import { getAlarmModule, usesNativeAlarm, type NativeAlarm } from '../../../../modules/alarm-module/src';
import { useAlarms } from './useAlarms';
import { useAlarmStoreHydrated } from './useAlarmStoreHydrated';
import { completeOccurrence, listOccurrences, restoreOutcome, saveRinging } from '@/features/execution/occurrences';
import { useExecutionStore } from '@/features/execution/hooks/useExecutionStore';
import { useUser } from '@/features/user/hooks/useUser';
import type Alarm from '../types/Alarm';

function alarmIdOf(notification: Notifications.Notification): string | undefined {
    const alarmId = notification.request.content.data?.alarmId;
    return typeof alarmId === 'string' ? alarmId : undefined;
}

export function selectAlarmToRecover(pending: NativeAlarm[], alarmIds: Set<string>) {
    return pending.find((alarm) => alarmIds.has(alarm.id));
}

export function fallbackOccurrence(notification: Notifications.Notification, alarm: Alarm) {
    const delivered = notification.date * 1000;
    if (!Number.isFinite(delivered) || delivered <= 0) throw new Error('Invalid notification date.');
    const nag = /:nag-(\d+)$/.exec(notification.request.identifier);
    const date = new Date(delivered - (nag ? Number(nag[1]) * 60_000 : 0));
    const [hour, minute] = alarm.time.split(':').map(Number);
    date.setHours(hour, minute, 0, 0);
    const triggeredAt = date.getTime();
    if (!Number.isFinite(triggeredAt)) throw new Error('Invalid alarm time.');
    return { occurrenceId: `local:${alarm.id}:${triggeredAt}`, triggeredAt };
}

// 알람 알림을 누르거나, 앱이 열려 있을 때 알람이 울리면 울림 화면으로 이동한다.
export function useAlarmNotificationNavigation() {
    const ready = Boolean(useRootNavigationState()?.key);
    const pathname = usePathname();
    const { alarmId: activeAlarmId, occurrenceId: activeOccurrenceId } = useGlobalSearchParams<{
        alarmId?: string; occurrenceId?: string;
    }>();
    const lastResponse = Notifications.useLastNotificationResponse();
    const { alarms, isReady } = useAlarms();
    const userId = useUser().data?.id;
    const setOutcome = useExecutionStore((state) => state.setOutcome);
    const hydrated = useAlarmStoreHydrated();
    const handled = useRef<string | null>(null);
    const [localVersion, setLocalVersion] = useState(0);
    // 이미 알람 진행 중이면 이어지는 알림이 와도 화면을 다시 열지 않는다.
    const executing = useRef(false);
    executing.current = pathname.startsWith('/execution');

    const open = (alarmId: string) => {
        if (executing.current) return;
        router.push({ pathname: '/execution/ringing', params: { alarmId } });
    };

    useEffect(() => {
        if (!ready || !lastResponse || usesNativeAlarm() || Platform.OS === 'ios') return;

        const key = `${lastResponse.notification.request.identifier}:${lastResponse.notification.date}`;
        const alarmId = alarmIdOf(lastResponse.notification);
        if (!alarmId || handled.current === key) return;

        handled.current = key;
        open(alarmId);
    }, [ready, lastResponse]);

    useEffect(() => {
        if (!ready || usesNativeAlarm() || Platform.OS === 'ios') return;

        const subscription = Notifications.addNotificationReceivedListener((notification) => {
            const alarmId = alarmIdOf(notification);
            if (alarmId) open(alarmId);
        });

        return () => subscription.remove();
    }, [ready]);

    useEffect(() => {
        if (!ready || !hydrated || !isReady || !userId || usesNativeAlarm() || Platform.OS !== 'ios') return;
        let active = true;
        const ingest = async (notification: Notifications.Notification) => {
            const alarm = alarms.find((item) => item.id === alarmIdOf(notification) && item.userId === userId);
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
        const received = Notifications.addNotificationReceivedListener((notification) => { void ingest(notification).catch(console.error); });
        const appState = AppState.addEventListener('change', (state) => { if (state === 'active') run(); });
        if (lastResponse) void ingest(lastResponse.notification).catch(console.error);
        run();
        return () => { active = false; received.remove(); appState.remove(); };
    }, [ready, hydrated, isReady, userId, alarms, lastResponse]);

    useEffect(() => {
        if (!ready || !hydrated || !isReady || !userId) return;
        let native: ReturnType<typeof getAlarmModule> | undefined;
        try {
            if (usesNativeAlarm()) native = getAlarmModule();
        } catch (error) {
            console.error(error);
            return;
        }
        let active = true;
        let navigating = false;
        const recover = async () => {
            const pending = native ? await native.getRingingAlarms() : [];
            const records = await listOccurrences(userId);
            if (!active) return;
            const byOccurrence = new Map(records.map((record) => [record.occurrenceId, record]));
            for (const item of pending) {
                const record = item.occurrenceId && byOccurrence.get(item.occurrenceId);
                if (record && (record.dismissed || ['result_saved', 'completed', 'insufficient_coins', 'cancelled'].includes(record.state)) && item.state !== 'ringing') {
                    await native?.acknowledgeOccurrence(record.occurrenceId);
                }
            }
            if (!active) return;
            const valid = pending.filter((item) => {
                const record = item.occurrenceId && byOccurrence.get(item.occurrenceId);
                return !record || (!record.dismissed && !['result_saved', 'completed', 'insufficient_coins', 'cancelled'].includes(record.state));
            });
            const alarmIds = new Set(alarms.map((item) => item.id));
            const alarm = valid.find((item) => pathname === '/execution/ringing' && alarmIds.has(item.id) &&
                item.id === activeAlarmId && item.occurrenceId === activeOccurrenceId) ??
                selectAlarmToRecover(valid, alarmIds);
            const result = records.find((item) =>
                ['result_saved', 'completed'].includes(item.state) && item.result && !item.resultViewedAt,
            );
            const solving = records.find((item) =>
                ['solving', 'submitting', 'submitted'].includes(item.state) && !item.dismissed && alarms.some((value) => value.id === item.alarmId),
            );
            const localRinging = !native && Platform.OS === 'ios' && records.find((item) =>
                ['ringing', 'stopped'].includes(item.state) && !item.dismissed &&
                alarms.some((value) => value.id === item.alarmId),
            );
            if (!alarm && localRinging && !executing.current && !navigating) {
                navigating = true;
                router.push({ pathname: '/execution/ringing', params: {
                    alarmId: localRinging.alarmId, occurrenceId: localRinging.occurrenceId,
                    triggeredAt: String(localRinging.triggeredAt),
                } });
                return;
            }
            if (!alarm && result && !executing.current && !navigating) {
                navigating = true;
                if (result.state === 'result_saved') await completeOccurrence(result.occurrenceId);
                if (active) {
                    setOutcome(restoreOutcome(result));
                    router.push({ pathname: '/execution/completed', params: { occurrenceId: result.occurrenceId } });
                }
                return;
            }
            if (!alarm && solving && !executing.current && !navigating) {
                navigating = true;
                router.push({ pathname: '/execution/solving', params: {
                    alarmId: solving.alarmId, occurrenceId: solving.occurrenceId,
                } });
                return;
            }
            if (!active || !alarm) return;
            if (pathname === '/execution/ringing' && activeAlarmId === alarm.id &&
                activeOccurrenceId === alarm.occurrenceId) {
                if (alarm.pendingStop) router.setParams({ nativeStop: '1' });
                router.setParams({
                    nativeFailure: alarm.state === 'failed' ? '1' : undefined,
                    nativeAudioError: alarm.audioError ? '1' : undefined,
                });
                return;
            }
            if (executing.current || navigating) return;
            navigating = true;
            const record = alarm.occurrenceId ? byOccurrence.get(alarm.occurrenceId) : undefined;
            if (record && ['solving', 'submitting', 'submitted'].includes(record.state) && alarm.state !== 'ringing') {
                await native?.acknowledgeOccurrence(record.occurrenceId);
                if (active) router.push({ pathname: '/execution/solving', params: {
                    alarmId: alarm.id, occurrenceId: record.occurrenceId,
                } });
                return;
            }
            router.push({
                pathname: '/execution/ringing',
                params: {
                    alarmId: alarm.id,
                    ...(alarm.occurrenceId ? { occurrenceId: alarm.occurrenceId } : {}),
                    ...(alarm.triggeredAt ? { triggeredAt: String(alarm.triggeredAt) } : {}),
                    ...(alarm.pendingStop ? { nativeStop: '1' } : {}),
                    ...(alarm.state === 'failed' ? { nativeFailure: '1' } : {}),
                    ...(alarm.audioError ? { nativeAudioError: '1' } : {}),
                },
            });
        };
        const run = () => { void recover().catch(console.error); };
        const subscription = native?.addListener('onAlarmStateChanged', run);
        const appState = AppState.addEventListener('change', (state) => { if (state === 'active') run(); });
        run();
        return () => { active = false; subscription?.remove(); appState.remove(); };
    }, [ready, hydrated, isReady, userId, alarms, pathname, activeAlarmId, activeOccurrenceId, localVersion]);
}
