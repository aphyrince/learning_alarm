import { randomUUID } from 'expo-crypto';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { deviceStorage } from '@/lib/storage/deviceStorage';
import type Alarm from '../types/Alarm';

export type AlarmInput = Omit<Alarm, 'id' | 'userId'>;

interface AlarmState {
    // 사용자 ID별로 알람을 나눠 저장한다.
    alarmsByUser: Record<string, Alarm[]>;
    pendingQuestionSyncByUser: Record<string, Record<string, PendingQuestionSync>>;
    addAlarm: (userId: string, input: AlarmInput) => Alarm;
    updateAlarm: (userId: string, id: string, changes: Partial<AlarmInput>) => void;
    toggleAlarm: (userId: string, id: string) => void;
    disableFiredOneShot: (userId: string, id: string) => void;
    removeAlarm: (userId: string, id: string) => void;
    clearQuestionSync: (userId: string, alarmId: string, requestId: string) => void;
    retryQuestionSync: (userId: string, alarmId: string, requestId: string) => void;
    enqueueQuestionPreparation: (userId: string, alarmId: string) => void;
}

export interface PendingQuestionSync {
    requestId: string;
    action: 'prepare' | 'cancel';
    reason: 'deleted' | 'disabled' | 'settings_changed';
    alarm?: Alarm;
}

const noPendingQuestionSync: Record<string, PendingQuestionSync> = {};

export function selectPendingQuestionSync(
    state: Pick<AlarmState, 'pendingQuestionSyncByUser'>,
    userId: string,
) {
    return state.pendingQuestionSyncByUser[userId] ?? noPendingQuestionSync;
}

function mapUserAlarms(
    state: AlarmState,
    userId: string,
    update: (alarms: Alarm[]) => Alarm[],
) {
    return { alarmsByUser: { ...state.alarmsByUser, [userId]: update(state.alarmsByUser[userId] ?? []) } };
}

// 알람은 서버에 저장하지 않고 기기에만 저장한다.
export const useAlarmStore = create<AlarmState>()(
    persist(
        (set, get) => ({
            alarmsByUser: {},
            pendingQuestionSyncByUser: {},
            addAlarm: (userId, input) => {
                const alarm: Alarm = { ...input, id: randomUUID(), userId };
                set((state) => ({
                    ...mapUserAlarms(state, userId, (alarms) => [...alarms, alarm]),
                    pendingQuestionSyncByUser: alarm.isEnabled
                        ? { ...state.pendingQuestionSyncByUser, [userId]: {
                            ...state.pendingQuestionSyncByUser[userId],
                            [alarm.id]: { requestId: randomUUID(), action: 'prepare', reason: 'settings_changed', alarm },
                        } }
                        : state.pendingQuestionSyncByUser,
                }));
                return alarm;
            },
            updateAlarm: (userId, id, changes) =>
                set((state) =>
                    {
                        const previous = (state.alarmsByUser[userId] ?? []).find((alarm) => alarm.id === id);
                        const updated = previous ? { ...previous, ...changes } : undefined;
                        const settingsChanged = previous && updated &&
                            (previous.studyPrompt !== updated.studyPrompt || previous.difficulty !== updated.difficulty ||
                                (previous.challengePercent ?? 0) !== (updated.challengePercent ?? 0));
                        const shouldSync = previous && updated &&
                            (settingsChanged || previous.isEnabled !== updated.isEnabled);
                        return {
                            ...mapUserAlarms(state, userId, (alarms) =>
                                alarms.map((alarm) => (alarm.id === id ? updated! : alarm)),
                            ),
                            ...(shouldSync ? {
                                pendingQuestionSyncByUser: {
                                    ...state.pendingQuestionSyncByUser,
                                    [userId]: {
                                        ...state.pendingQuestionSyncByUser[userId],
                                        [id]: {
                                            requestId: randomUUID(),
                                            action: updated!.isEnabled ? 'prepare' as const : 'cancel' as const,
                                            reason: !updated!.isEnabled ? 'disabled' as const : 'settings_changed' as const,
                                            ...(updated!.isEnabled ? { alarm: updated } : {}),
                                        },
                                    },
                                },
                            } : {}),
                        };
                    },
                ),
            toggleAlarm: (userId, id) =>
                set((state) => {
                    const previous = (state.alarmsByUser[userId] ?? []).find((alarm) => alarm.id === id);
                    if (!previous) return state;
                    const alarm = { ...previous, isEnabled: !previous.isEnabled };
                    return {
                        ...mapUserAlarms(state, userId, (alarms) =>
                            alarms.map((item) => item.id === id ? alarm : item),
                        ),
                        pendingQuestionSyncByUser: {
                            ...state.pendingQuestionSyncByUser,
                            [userId]: {
                                ...state.pendingQuestionSyncByUser[userId],
                                [id]: {
                                    requestId: randomUUID(),
                                    action: alarm.isEnabled ? 'prepare' : 'cancel',
                                    reason: alarm.isEnabled ? 'settings_changed' : 'disabled',
                                    ...(alarm.isEnabled ? { alarm } : {}),
                                },
                            },
                        },
                    };
                }),
            disableFiredOneShot: (userId, id) =>
                set((state) => ({
                    ...mapUserAlarms(state, userId, (alarms) =>
                        alarms.map((alarm) => alarm.id === id ? { ...alarm, isEnabled: false } : alarm),
                    ),
                })),
            removeAlarm: (userId, id) =>
                set((state) =>
                    ({
                        ...mapUserAlarms(state, userId, (alarms) =>
                            alarms.filter((alarm) => alarm.id !== id),
                        ),
                        pendingQuestionSyncByUser: {
                            ...state.pendingQuestionSyncByUser,
                            [userId]: {
                                ...state.pendingQuestionSyncByUser[userId],
                                [id]: { requestId: randomUUID(), action: 'cancel', reason: 'deleted' },
                            },
                        },
                    }),
                ),
            clearQuestionSync: (userId, alarmId, requestId) => {
                const pending = get().pendingQuestionSyncByUser[userId]?.[alarmId];
                if (!pending || pending.requestId !== requestId) return;
                set((state) => {
                    const userPending = { ...state.pendingQuestionSyncByUser[userId] };
                    delete userPending[alarmId];
                    return {
                        pendingQuestionSyncByUser: {
                            ...state.pendingQuestionSyncByUser,
                            [userId]: userPending,
                        },
                    };
                });
            },
            retryQuestionSync: (userId, alarmId, requestId) => {
                const pending = get().pendingQuestionSyncByUser[userId]?.[alarmId];
                if (!pending || pending.requestId !== requestId) return;
                set((state) => ({
                    pendingQuestionSyncByUser: {
                        ...state.pendingQuestionSyncByUser,
                        [userId]: {
                            ...state.pendingQuestionSyncByUser[userId],
                            [alarmId]: { ...pending, requestId: randomUUID() },
                        },
                    },
                }));
            },
            enqueueQuestionPreparation: (userId, alarmId) => {
                const alarm = get().alarmsByUser[userId]?.find((item) => item.id === alarmId);
                if (!alarm?.isEnabled) return;
                set((state) => ({
                    pendingQuestionSyncByUser: {
                        ...state.pendingQuestionSyncByUser,
                        [userId]: {
                            ...state.pendingQuestionSyncByUser[userId],
                            [alarmId]: {
                                requestId: randomUUID(),
                                action: 'prepare',
                                reason: 'settings_changed',
                                alarm,
                            },
                        },
                    },
                }));
            },
        }),
        {
            name: 'LEARNING_ALARM_ALARMS',
            version: 3,
            storage: deviceStorage,
            partialize: (state) => ({
                alarmsByUser: state.alarmsByUser,
                pendingQuestionSyncByUser: state.pendingQuestionSyncByUser,
            }),
            // v1은 모든 알람을 하나의 배열에 저장했다.
            migrate: (persisted, version) => {
                const persistedState = persisted && typeof persisted === 'object'
                    ? persisted as Record<string, unknown>
                    : {};
                const old = persistedState as { alarms?: Alarm[] };
                if (version >= 3) return persisted as AlarmState;
                if (version >= 2) {
                    return { ...persistedState, pendingQuestionSyncByUser: {} } as AlarmState;
                }
                if (!old.alarms) return { ...persistedState, pendingQuestionSyncByUser: {} } as AlarmState;
                const alarmsByUser: Record<string, Alarm[]> = {};
                for (const alarm of old.alarms) {
                    (alarmsByUser[alarm.userId] ??= []).push(alarm);
                }
                return { alarmsByUser, pendingQuestionSyncByUser: {} } as AlarmState;
            },
        },
    ),
);
