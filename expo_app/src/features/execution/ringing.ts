import { Vibration } from 'react-native';
import type Alarm from '@/features/alarm/types/Alarm';
import { useAlarmStore } from '@/features/alarm/hooks/useAlarmStore';
import { postponeNags, resetNags } from '@/features/alarm/notifications/scheduler';
import { soundSettingsOf } from '@/features/alarm/utils/sound';
import { getAlarmModule, hasAlarmModule, usesNativeAlarm } from '../../../modules/alarm-module/src';
import { getOccurrence, markSilenced } from './occurrences';

export interface RingingAlarm {
    alarmId: string;
    occurrenceId: string;
    alarm?: Alarm; // 울리는 사이 지워졌거나 로그아웃했으면 없다.
}

const VIBRATION_PATTERN = [500, 500];

// 끄는 도중에 다시 울리기 시작하지 않도록 순서대로 실행한다.
let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = queue.then(operation);
    queue = result.catch(() => undefined);
    return result;
}

// 문제를 풀 때까지 소리와 진동을 유지한다. 주기적으로 반복해서 호출한다.
export function keepRinging({ alarmId, occurrenceId, alarm }: RingingAlarm): Promise<void> {
    return enqueue(async () => {
        if (!usesNativeAlarm() && (await getOccurrence(occurrenceId))?.silencedAt) return;

        if (hasAlarmModule()) {
            await getAlarmModule().keepRinging(alarmId, soundSettingsOf(alarm));
        } else {
            Vibration.vibrate(VIBRATION_PATTERN, true);
        }
        // 네이티브 예약을 쓸 수 없으면, 앱이 꺼졌을 때 울릴 알림을 계속 뒤로 미뤄 둔다.
        if (!usesNativeAlarm() && alarm) await postponeNags(alarm);
    });
}

// 알람을 완전히 끈다. 문제를 푼 뒤에만 호출한다.
export function silenceAlarm({ alarmId, occurrenceId, alarm }: RingingAlarm): Promise<void> {
    return enqueue(async () => {
        // 먼저 꺼 두지 않으면 한 번짜리 알람이 다음 날로 다시 예약된다.
        if (alarm?.repeatDays.length === 0) {
            useAlarmStore.getState().disableFiredOneShot(alarm.userId, alarm.id);
        }
        if (usesNativeAlarm()) {
            const native = getAlarmModule();
            await native.stopOccurrence(alarmId, occurrenceId);
            await native.acknowledgeOccurrence(occurrenceId);
            return;
        }
        await markSilenced(occurrenceId);
        Vibration.cancel();
        if (hasAlarmModule()) await getAlarmModule().stopInAppRinging();
        await resetNags(alarmId, alarm);
    });
}
