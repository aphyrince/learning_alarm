import { randomUUID } from 'expo-crypto';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { deviceStorage } from '@/lib/storage/deviceStorage';
import type Alarm from '../types/Alarm';

export type AlarmInput = Omit<Alarm, 'id' | 'userId'>;

interface AlarmState {
    // 사용자 ID별로 알람을 나눠 저장한다.
    alarmsByUser: Record<string, Alarm[]>;
    addAlarm: (userId: string, input: AlarmInput) => Alarm;
    updateAlarm: (userId: string, id: string, changes: Partial<AlarmInput>) => void;
    toggleAlarm: (userId: string, id: string) => void;
    removeAlarm: (userId: string, id: string) => void;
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
        (set) => ({
            alarmsByUser: {},
            addAlarm: (userId, input) => {
                const alarm: Alarm = { ...input, id: randomUUID(), userId };
                set((state) => mapUserAlarms(state, userId, (alarms) => [...alarms, alarm]));
                return alarm;
            },
            updateAlarm: (userId, id, changes) =>
                set((state) =>
                    mapUserAlarms(state, userId, (alarms) =>
                        alarms.map((alarm) => (alarm.id === id ? { ...alarm, ...changes } : alarm)),
                    ),
                ),
            toggleAlarm: (userId, id) =>
                set((state) =>
                    mapUserAlarms(state, userId, (alarms) =>
                        alarms.map((alarm) =>
                            alarm.id === id ? { ...alarm, isEnabled: !alarm.isEnabled } : alarm,
                        ),
                    ),
                ),
            removeAlarm: (userId, id) =>
                set((state) =>
                    mapUserAlarms(state, userId, (alarms) =>
                        alarms.filter((alarm) => alarm.id !== id),
                    ),
                ),
        }),
        {
            name: 'LEARNING_ALARM_ALARMS',
            version: 2,
            storage: deviceStorage,
            partialize: (state) => ({ alarmsByUser: state.alarmsByUser }),
            // v1은 모든 알람을 하나의 배열에 저장했다.
            migrate: (persisted, version) => {
                const old = persisted as { alarms?: Alarm[] } | undefined;
                if (version >= 2 || !old?.alarms) return persisted as AlarmState;
                const alarmsByUser: Record<string, Alarm[]> = {};
                for (const alarm of old.alarms) {
                    (alarmsByUser[alarm.userId] ??= []).push(alarm);
                }
                return { alarmsByUser } as AlarmState;
            },
        },
    ),
);
