import { useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, Platform } from 'react-native';
import { getAlarmModule, usesNativeAlarm } from '../../../../modules/alarm-module/src';
import { useUser } from '@/features/user/hooks/useUser';
import { useSettingStore } from '@/features/settings/hooks/useSettingStore';
import { selectPendingQuestionSync, useAlarmStore } from './useAlarmStore';
import { settingsKeyOf } from '../utils/preparation';
import { useAlarmStoreHydrated } from './useAlarmStoreHydrated';
import {
    cancelAllAlarmNotifications,
    cancelMissingNativeAlarms,
    ensureNotificationPermission,
    findFiredOneShotAlarms,
    setupNotifications,
    syncNotifications,
} from '../notifications/scheduler';
import type Alarm from '../types/Alarm';
import { cancelQuestionPreparation, queueQuestionPreparation, resumeQuestionPreparation } from '@/features/question/api/recommendations';
import { ApiError } from '@/lib/api/request';
import { t } from '@/lib/i18n';
import { readSession, withSessionLock } from '@/features/user/api/session/session';
import { markPreparing } from '../notifications/preparationReady';
import { rememberPreparation } from '../utils/rememberPreparation';
import { removePreparedQuestion } from '@/features/question/preparedQuestions';

const noAlarms: Alarm[] = [];

// 저장된 알람 목록과 예약된 알림을 일치시킨다. 앱 최상단에서 한 번만 사용한다.
// 알람·로그인 사용자·알림·언어 설정이 바뀔 때마다 다시 예약한다.
export function useAlarmNotificationSync() {
    const hydrated = useAlarmStoreHydrated();
    const { data: user, isPending } = useUser();
    const userId = user?.id ?? '';
    const alarms = useAlarmStore((state) => state.alarmsByUser[userId] ?? noAlarms);
    const pendingQuestionSync = useAlarmStore((state) => selectPendingQuestionSync(state, userId));
    const notificationsEnabled = useSettingStore((state) => state.notificationsEnabled);
    const language = useSettingStore((state) => state.language);
    const reconciledUser = useRef<string | null>(null);
    const warned = useRef(new Set<string>());
    const failedAtResume = useRef(new Map<string, number>());
    const queue = useRef<Promise<void>>(Promise.resolve());
    const [resume, setResume] = useState(0);

    useEffect(() => {
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active') setResume((value) => value + 1);
        });
        return () => subscription.remove();
    }, []);

    useEffect(() => {
        if (!usesNativeAlarm()) return;
        try {
            const subscription = getAlarmModule().addListener('onAlarmStateChanged', () => {
                setResume((value) => value + 1);
            });
            return () => subscription.remove();
        } catch (error) {
            console.error(error);
        }
    }, []);

    useEffect(() => {
        setupNotifications().catch(console.error);
    }, [language]);

    // 'before_alarm' 알람의 문제 준비 시각이 되면 요청한다. 앱이 꺼져 있으면 알람이 울릴 때 준비한다.
    useEffect(() => {
        if (!hydrated || !userId) return;
        const enqueueDue = () => useAlarmStore.getState().enqueueDuePreparations(userId);
        enqueueDue();
        const timer = setInterval(enqueueDue, 60 * 1000);
        return () => clearInterval(timer);
    }, [hydrated, userId, alarms, resume]);

    useEffect(() => {
        // 저장소나 사용자 정보를 읽기 전에 동기화하면 예약된 알림이 모두 지워진다.
        if (!hydrated || isPending) return;

        let active = true;
        const run = async () => {
            if (!active) return;
            for (const [alarmId, pending] of Object.entries(pendingQuestionSync)) {
                if (!active) return;
                const current = useAlarmStore.getState().pendingQuestionSyncByUser[userId]?.[alarmId];
                if (!userId || current?.requestId !== pending.requestId) continue;
                const failureKey = `${userId}:${alarmId}`;
                // 실패한 요청은 앱을 다시 열 때까지 기다린다. 사용자가 다시 시도하면 실패 기록이 지워져 바로 보낸다.
                if (pending.failure && failedAtResume.current.get(failureKey) === resume) continue;
                let retried = false;
                try {
                    if (pending.action === 'cancel') {
                        const cancelled = await cancelQuestionPreparation(alarmId, pending.reason);
                        // 정리한 준비의 문제는 더 이상 쓸 수 없다. 보류했다가 다시 쓰면 그때 다시 받는다.
                        await removePreparedQuestion(userId, alarmId);
                        const alarm = useAlarmStore.getState().alarmsByUser[userId]?.find((item) => item.id === alarmId);
                        if (
                            cancelled.held &&
                            alarm &&
                            (!pending.heldSettingsKey || pending.heldSettingsKey === settingsKeyOf(alarm))
                        ) {
                            useAlarmStore.getState().markHeldPreparation(
                                userId,
                                alarmId,
                                pending.heldSettingsKey ?? settingsKeyOf(alarm),
                            );
                        }
                    } else if (pending.alarm) {
                        const input = {
                            alarmId,
                            requestId: pending.requestId,
                            studyPrompt: pending.alarm.studyPrompt,
                            difficulty: pending.alarm.difficulty,
                            customDifficulty: pending.alarm.customDifficulty,
                            challengePercent: pending.alarm.challengePercent ?? 0,
                        };
                        let prepared: Awaited<ReturnType<typeof queueQuestionPreparation>> | { status: 'ready' } | undefined;
                        if (pending.holdExisting) {
                            const held = await cancelQuestionPreparation(alarmId, 'disabled');
                            if (held.held) {
                                useAlarmStore.getState().markHeldPreparation(
                                    userId,
                                    alarmId,
                                    settingsKeyOf(pending.alarm),
                                );
                            }
                        }
                        // 보류했던 문제를 쓰기로 했다면 먼저 이어 쓰고, 쓸 수 없을 때만 새로 준비한다.
                        if (pending.action === 'resume' && (await resumeQuestionPreparation(input)).resumed) {
                            prepared = { status: 'ready' };
                        }
                        // 새로 준비하는 문제는 준비가 끝났을 때 알린다.
                        if (!prepared) markPreparing(userId, alarmId);
                        try {
                            prepared ??= await queueQuestionPreparation(input);
                        } catch (error) {
                            if (!(error instanceof ApiError && error.code === 'PREPARATION_EXISTS')) throw error;
                            if (!active || useAlarmStore.getState().pendingQuestionSyncByUser[userId]?.[alarmId]?.requestId !== pending.requestId) continue;
                            await cancelQuestionPreparation(alarmId, 'settings_changed');
                            prepared = await queueQuestionPreparation(input);
                        }
                        // 바로 준비된 문제는 상태 조회를 기다리지 않고 기기에 저장한다.
                        if ('preparationId' in prepared) {
                            const current = useAlarmStore.getState().alarmsByUser[userId]?.find((item) => item.id === alarmId);
                            if (current) await rememberPreparation(userId, current, prepared).catch(console.error);
                        }
                        if (prepared.status === 'failed' || prepared.status === 'cancelled') {
                            failedAtResume.current.set(failureKey, resume);
                            retried = true;
                            useAlarmStore.getState().retryQuestionSync(userId, alarmId, pending.requestId, 'error');
                            throw new Error('Question preparation failed.');
                        }
                    }
                    useAlarmStore.getState().clearQuestionSync(userId, alarmId, pending.requestId);
                    if (pending.action === 'resume') {
                        useAlarmStore.getState().markHeldPreparation(userId, alarmId, null);
                    }
                    failedAtResume.current.delete(failureKey);
                    warned.current.delete(`preparation:${alarmId}`);
                } catch (error) {
                    console.error('Alarm question preparation sync failed.', error);
                    if (pending.action !== 'cancel') failedAtResume.current.set(failureKey, resume);
                    if (!retried && pending.action !== 'cancel') {
                        useAlarmStore.getState().failQuestionSync(
                            userId, alarmId, pending.requestId,
                            error instanceof ApiError && error.code === 'INSUFFICIENT_BALANCE' ? 'balance' : 'error',
                        );
                    }
                    if (!warned.current.has(`preparation:${alarmId}`)) {
                        warned.current.add(`preparation:${alarmId}`);
                        Alert.alert(t('sync.prepareFailed'), t('sync.prepareFailedBody'));
                    }
                }
            }
            if (!notificationsEnabled) {
                reconciledUser.current = null;
                await cancelAllAlarmNotifications();
                return;
            }
            if (!userId) {
                if (await withSessionLock(readSession)) return;
                if (!active) return;
                reconciledUser.current = null;
                await cancelAllAlarmNotifications();
                return;
            }
            if (usesNativeAlarm()) {
                let native: ReturnType<typeof getAlarmModule>;
                try {
                    native = getAlarmModule();
                } catch (error) {
                    console.error(error);
                    if (!warned.current.has('module')) {
                        warned.current.add('module');
                        Alert.alert(t('sync.noModule'), t('sync.noModuleBody'));
                    }
                    return;
                }
                if (!active) return;
                if (Platform.OS === 'android') await cancelMissingNativeAlarms(alarms);
                if (!active) return;
                if (Platform.OS === 'ios') await native.requestPermissions();
                const permission = await native.getPermissions();
                if (!permission.supported) throw new Error('이 기기에서 네이티브 알람을 사용할 수 없습니다.');
                if (!permission.exactAlarm) {
                    if (!warned.current.has('exact')) {
                        warned.current.add('exact');
                        Alert.alert(t('sync.exactAlarm'), t('sync.exactAlarmBody'), [
                            { text: t('common.later'), style: 'cancel' },
                            { text: t('common.openSettings'), onPress: () => {
                                const open = Platform.OS === 'android' ? native.requestPermissions() : Linking.openSettings();
                                void open.catch(console.error);
                            } },
                        ]);
                    }
                    return;
                }
                if (Platform.OS === 'android' && !(await ensureNotificationPermission())) {
                    if (!warned.current.has('notifications')) {
                        warned.current.add('notifications');
                        Alert.alert(t('sync.notification'), t('sync.notificationBody'), [
                            { text: t('common.later'), style: 'cancel' },
                            { text: t('common.openSettings'), onPress: () => void Linking.openSettings().catch(console.error) },
                        ]);
                    }
                    return;
                }
                if (Platform.OS === 'android' && !permission.fullScreen && !warned.current.has('fullScreen')) {
                    warned.current.add('fullScreen');
                    Alert.alert(t('sync.fullScreen'), t('sync.fullScreenBody'), [
                        { text: t('common.later'), style: 'cancel' },
                        { text: t('common.openSettings'), onPress: () => void native.openFullScreenSettings().catch(console.error) },
                    ]);
                }
            } else if (!(await ensureNotificationPermission())) return;
            if (!active) return;

            // 앱을 켠 직후 한 번만, 이미 울린 한 번짜리 알람을 끈다.
            // 끈 알람이 있으면 알람 목록이 바뀌어 effect가 다시 실행되므로 그때 동기화한다.
            if (reconciledUser.current !== userId) {
                reconciledUser.current = userId;
                const fired = await findFiredOneShotAlarms(alarms);
                const { disableFiredOneShot } = useAlarmStore.getState();
                for (const id of fired) disableFiredOneShot(userId, id);
                if (fired.length > 0) return;
            }

            await syncNotifications(alarms);
            warned.current.delete('sync');
        };

        queue.current = queue.current.then(run).catch((error: unknown) => {
            console.error(error);
            if (!warned.current.has('sync')) {
                warned.current.add('sync');
                Alert.alert(t('sync.failed'), t('sync.failedBody'));
            }
        });
        return () => { active = false; };
    }, [hydrated, isPending, userId, alarms, pendingQuestionSync, notificationsEnabled, language, resume]);
}
