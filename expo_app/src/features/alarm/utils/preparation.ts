import type Alarm from '../types/Alarm';
import type { PrepareTiming } from '../types/Alarm';
import { nextAlarmDate } from './time';

export const MIN_PREPARE_HOURS = 1;
export const MAX_PREPARE_HOURS = 72;
export const DEFAULT_PREPARE_HOURS = 3;

const HOUR_MS = 60 * 60 * 1000;

type PrepareSettings = Pick<Alarm, 'prepareTiming' | 'prepareHoursBefore'>;

export const prepareTimingOf = (alarm: PrepareSettings): PrepareTiming =>
    alarm.prepareTiming ?? 'after_solve';

// 문제 생성에 영향을 주는 설정. 이 값이 같아야 보류해 둔 문제를 다시 쓸 수 있다.
export const settingsKeyOf = (
    alarm: Pick<Alarm, 'studyPrompt' | 'difficulty' | 'customDifficulty' | 'challengePercent'>,
): string =>
    JSON.stringify([
        alarm.studyPrompt,
        alarm.difficulty,
        alarm.difficulty === '커스텀' ? (alarm.customDifficulty ?? null) : null,
        alarm.challengePercent ?? 0,
    ]);

export function prepareHoursOf(alarm: PrepareSettings): number {
    const hours = alarm.prepareHoursBefore ?? DEFAULT_PREPARE_HOURS;
    return Math.min(MAX_PREPARE_HOURS, Math.max(MIN_PREPARE_HOURS, Math.trunc(hours)));
}

// 알람이 다음에 울릴 시각과, 'before_alarm'일 때 문제를 준비하기 시작할 시각.
export function nextFireAt(alarm: Pick<Alarm, 'time' | 'repeatDays'>, now = new Date()) {
    return nextAlarmDate(alarm.time, alarm.repeatDays, now).getTime();
}

export function prepareStartAt(alarm: Alarm, now = new Date()) {
    return nextFireAt(alarm, now) - prepareHoursOf(alarm) * HOUR_MS;
}

// now: 지금 요청한다 / later: 정해진 시각에 요청한다 / never: 자동으로 요청하지 않는다
export function preparePlan(alarm: Alarm, now = new Date()): 'now' | 'later' | 'never' {
    const timing = prepareTimingOf(alarm);
    if (timing === 'none') return 'never';
    if (timing === 'after_solve') return 'now';
    return prepareStartAt(alarm, now) <= now.getTime() ? 'now' : 'later';
}

export function prepareTimingLabel(alarm: PrepareSettings): string {
    const timing = prepareTimingOf(alarm);
    if (timing === 'none') return '자동 준비 안 함';
    if (timing === 'before_alarm') return `알람 ${prepareHoursOf(alarm)}시간 전`;
    return '문제 풀이 직후';
}
