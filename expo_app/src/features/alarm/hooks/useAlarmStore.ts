import { randomUUID } from 'expo-crypto';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { deviceStorage } from '@/lib/storage/deviceStorage';
import type Alarm from '../types/Alarm';
import { nextFireAt, prepareHoursOf, prepareStartAt, prepareTimingOf, preparePlan } from '../utils/preparation';

export type AlarmInput = Omit<Alarm, 'id' | 'userId'>;

interface AlarmState {
    // 사용자 ID별로 알람을 나눠 저장한다.
    alarmsByUser: Record<string, Alarm[]>;
    pendingQuestionSyncByUser: Record<string, Record<string, PendingQuestionSync>>;
    // 'before_alarm' 알람에서 문제를 이미 요청한 알람 시각. 같은 시각에 중복 요청하지 않기 위해 쓴다.
    duePreparedByUser: Record<string, Record<string, number>>;
    addAlarm: (userId: string, input: AlarmInput) => Alarm;
    updateAlarm: (userId: string, id: string, changes: Partial<AlarmInput>) => void;
    toggleAlarm: (userId: string, id: string) => void;
    disableFiredOneShot: (userId: string, id: string) => void;
    removeAlarm: (userId: string, id: string) => void;
    clearQuestionSync: (userId: string, alarmId: string, requestId: string) => void;
    retryQuestionSync: (userId: string, alarmId: string, requestId: string, failure?: QuestionSyncFailure) => void;
    failQuestionSync: (userId: string, alarmId: string, requestId: string, failure: QuestionSyncFailure) => void;
    enqueueQuestionPreparation: (userId: string, alarmId: string) => void;
    enqueueDuePreparations: (userId: string, now?: number) => void;
}

export type QuestionSyncFailure = 'balance' | 'error';

export interface PendingQuestionSync {
    requestId: string;
    action: 'prepare' | 'cancel';
    reason: 'deleted' | 'disabled' | 'settings_changed';
    alarm?: Alarm;
    failure?: QuestionSyncFailure;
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

const prepareEntry = (alarm: Alarm): PendingQuestionSync => ({
    requestId: randomUUID(),
    action: 'prepare',
    reason: 'settings_changed',
    alarm,
});

// 문제 준비 시점 설정에 따라 지금 요청할지 정한다. discardStale이면 요청하지 않는 경우에도 이전 준비를 정리한다.
function planPreparation(alarm: Alarm, discardStale: boolean) {
    if (alarm.isEnabled && preparePlan(alarm) === 'now') {
        return {
            entry: prepareEntry(alarm),
            due: prepareTimingOf(alarm) === 'before_alarm' ? nextFireAt(alarm) : undefined,
        };
    }
    const entry: PendingQuestionSync | undefined = discardStale && alarm.isEnabled
        ? { requestId: randomUUID(), action: 'cancel', reason: 'settings_changed' }
        : undefined;
    return { entry, due: undefined };
}

function withSync(
    state: AlarmState,
    userId: string,
    alarmId: string,
    plan: { entry: PendingQuestionSync | undefined; due: number | undefined },
) {
    const due = { ...state.duePreparedByUser?.[userId] };
    if (plan.due === undefined) delete due[alarmId];
    else due[alarmId] = plan.due;
    return {
        pendingQuestionSyncByUser: plan.entry
            ? {
                ...state.pendingQuestionSyncByUser,
                [userId]: { ...state.pendingQuestionSyncByUser[userId], [alarmId]: plan.entry },
            }
            : state.pendingQuestionSyncByUser,
        duePreparedByUser: { ...state.duePreparedByUser, [userId]: due },
    };
}

// 알람은 서버에 저장하지 않고 기기에만 저장한다.
export const useAlarmStore = create<AlarmState>()(
    persist(
        (set, get) => ({
            alarmsByUser: {},
            pendingQuestionSyncByUser: {},
            duePreparedByUser: {},
            addAlarm: (userId, input) => {
                const alarm: Alarm = { ...input, id: randomUUID(), userId };
                set((state) => ({
                    ...mapUserAlarms(state, userId, (alarms) => [...alarms, alarm]),
                    ...withSync(state, userId, alarm.id, planPreparation(alarm, false)),
                }));
                return alarm;
            },
            updateAlarm: (userId, id, changes) =>
                set((state) =>
                    {
                        const previous = (state.alarmsByUser[userId] ?? []).find((alarm) => alarm.id === id);
                        if (!previous) return state;
                        const updated = { ...previous, ...changes };
                        const settingsChanged =
                            previous.studyPrompt !== updated.studyPrompt || previous.difficulty !== updated.difficulty ||
                            (previous.challengePercent ?? 0) !== (updated.challengePercent ?? 0);
                        const enabledChanged = previous.isEnabled !== updated.isEnabled;
                        const hoursOf = (alarm: Alarm) =>
                            prepareTimingOf(alarm) === 'before_alarm' ? prepareHoursOf(alarm) : 0;
                        const timingChanged =
                            prepareTimingOf(previous) !== prepareTimingOf(updated) ||
                            hoursOf(previous) !== hoursOf(updated);
                        const alarms = mapUserAlarms(state, userId, (items) =>
                            items.map((alarm) => (alarm.id === id ? updated : alarm)),
                        );
                        if (!updated.isEnabled) {
                            if (!enabledChanged) return alarms;
                            return {
                                ...alarms,
                                ...withSync(state, userId, id, {
                                    entry: { requestId: randomUUID(), action: 'cancel', reason: 'disabled' },
                                    due: undefined,
                                }),
                            };
                        }
                        if (!settingsChanged && !enabledChanged && !timingChanged) return alarms;
                        const plan = planPreparation(updated, settingsChanged);
                        // 시점만 바뀐 경우, 이미 준비된 문제나 예약 정보는 그대로 둔다.
                        if (!settingsChanged && !enabledChanged && !plan.entry) return alarms;
                        return { ...alarms, ...withSync(state, userId, id, plan) };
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
                        ...withSync(
                            state,
                            userId,
                            id,
                            alarm.isEnabled
                                ? planPreparation(alarm, false)
                                : {
                                    entry: { requestId: randomUUID(), action: 'cancel', reason: 'disabled' },
                                    due: undefined,
                                },
                        ),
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
            retryQuestionSync: (userId, alarmId, requestId, failure = 'error') => {
                const pending = get().pendingQuestionSyncByUser[userId]?.[alarmId];
                if (!pending || pending.requestId !== requestId) return;
                set((state) => ({
                    pendingQuestionSyncByUser: {
                        ...state.pendingQuestionSyncByUser,
                        [userId]: {
                            ...state.pendingQuestionSyncByUser[userId],
                            [alarmId]: { ...pending, requestId: randomUUID(), failure },
                        },
                    },
                }));
            },
            // 같은 요청 ID로 다시 시도하도록 두면서 실패했다는 사실만 기록한다.
            failQuestionSync: (userId, alarmId, requestId, failure) => {
                const pending = get().pendingQuestionSyncByUser[userId]?.[alarmId];
                if (!pending || pending.requestId !== requestId || pending.failure === failure) return;
                set((state) => ({
                    pendingQuestionSyncByUser: {
                        ...state.pendingQuestionSyncByUser,
                        [userId]: { ...state.pendingQuestionSyncByUser[userId], [alarmId]: { ...pending, failure } },
                    },
                }));
            },
            enqueueQuestionPreparation: (userId, alarmId) => {
                const alarm = get().alarmsByUser[userId]?.find((item) => item.id === alarmId);
                if (!alarm?.isEnabled) return;
                const plan = planPreparation(alarm, false);
                if (!plan.entry) return;
                set((state) => withSync(state, userId, alarmId, plan));
            },
            enqueueDuePreparations: (userId, now = Date.now()) => {
                const state = get();
                const pending = state.pendingQuestionSyncByUser[userId] ?? noPendingQuestionSync;
                const prepared = state.duePreparedByUser?.[userId] ?? {};
                const date = new Date(now);
                const entries: Record<string, PendingQuestionSync> = {};
                const due = { ...prepared };
                for (const alarm of state.alarmsByUser[userId] ?? []) {
                    if (!alarm.isEnabled || prepareTimingOf(alarm) !== 'before_alarm' || pending[alarm.id]) continue;
                    const fireAt = nextFireAt(alarm, date);
                    if (prepareStartAt(alarm, date) > now || prepared[alarm.id] === fireAt) continue;
                    entries[alarm.id] = prepareEntry(alarm);
                    due[alarm.id] = fireAt;
                }
                if (Object.keys(entries).length === 0) return;
                set((current) => ({
                    pendingQuestionSyncByUser: {
                        ...current.pendingQuestionSyncByUser,
                        [userId]: { ...current.pendingQuestionSyncByUser[userId], ...entries },
                    },
                    duePreparedByUser: { ...current.duePreparedByUser, [userId]: due },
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
                duePreparedByUser: state.duePreparedByUser,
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
