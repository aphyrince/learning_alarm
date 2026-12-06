import { useCallback } from 'react';
import { useUser } from '@/features/user/hooks/useUser';
import type Alarm from '../types/Alarm';
import { type AlarmInput, useAlarmStore } from './useAlarmStore';

const noAlarms: Alarm[] = [];

// 로그인한 사용자의 알람만 조회하고 수정한다. 로그인하지 않았으면 빈 목록이다.
export function useAlarms() {
    const userId = useUser().data?.id ?? '';
    const alarms = useAlarmStore((state) => state.alarmsByUser[userId] ?? noAlarms);
    const { addAlarm, updateAlarm, toggleAlarm, removeAlarm, moveAlarm, sortAlarmsByTime } = useAlarmStore.getState();

    return {
        alarms,
        isReady: userId !== '',
        add: useCallback((input: AlarmInput) => addAlarm(userId, input), [addAlarm, userId]),
        update: useCallback(
            (id: string, changes: Partial<AlarmInput>) => updateAlarm(userId, id, changes),
            [updateAlarm, userId],
        ),
        toggle: useCallback(
            (id: string, options?: { resumeHeld?: boolean }) => toggleAlarm(userId, id, options),
            [toggleAlarm, userId],
        ),
        remove: useCallback((id: string) => removeAlarm(userId, id), [removeAlarm, userId]),
        move: useCallback((id: string, offset: -1 | 1) => moveAlarm(userId, id, offset), [moveAlarm, userId]),
        sortByTime: useCallback(() => sortAlarmsByTime(userId), [sortAlarmsByTime, userId]),
    };
}
