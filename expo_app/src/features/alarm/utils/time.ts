// 요일은 JS Date.getDay()와 같이 0(일) ~ 6(토)로 저장한다.
export const dayLabels = ['일', '월', '화', '수', '목', '금', '토'] as const;

// 화면에는 월요일부터 보여 준다.
export const displayDayOrder = [1, 2, 3, 4, 5, 6, 0] as const;

export interface TimeParts {
    hour: number;
    minute: number;
}

export function parseTime(time: string): TimeParts {
    const [hour, minute] = time.split(':').map(Number);
    return { hour: hour || 0, minute: minute || 0 };
}

export function toTimeString({ hour, minute }: TimeParts): string {
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export type DayPeriod = '오전' | '오후';

// 0~23시를 오전/오후와 1~12시로 나눈다.
export function to12Hour(hour24: number): { period: DayPeriod; hour: number } {
    return { period: hour24 < 12 ? '오전' : '오후', hour: hour24 % 12 === 0 ? 12 : hour24 % 12 };
}

export function from12Hour(period: DayPeriod, hour: number): number {
    return (hour % 12) + (period === '오후' ? 12 : 0);
}

// 07:30 -> { period: '오전', text: '7:30' }
export function formatTime(time: string) {
    const { hour, minute } = parseTime(time);
    return {
        period: hour < 12 ? '오전' : '오후',
        text: `${hour % 12 === 0 ? 12 : hour % 12}:${String(minute).padStart(2, '0')}`,
    };
}

export function formatRepeat(repeatDays: number[]): string {
    if (repeatDays.length === 0) return '한 번만';
    if (repeatDays.length === 7) return '매일';
    return displayDayOrder
        .filter((day) => repeatDays.includes(day))
        .map((day) => dayLabels[day])
        .join(' ');
}

// 반복하지 않는 알람이 다음에 울릴 시각.
export function nextOccurrence(time: string, now = new Date()): Date {
    const { hour, minute } = parseTime(time);
    const next = new Date(now);
    next.setHours(hour, minute, 0, 0);
    if (next <= now) next.setDate(next.getDate() + 1);
    return next;
}

// 반복 요일을 고려해 다음에 울릴 시각을 구한다.
export function nextAlarmDate(time: string, repeatDays: number[], now = new Date()): Date {
    const first = nextOccurrence(time, now);
    if (repeatDays.length === 0) return first;

    for (let offset = 0; offset < 7; offset++) {
        const candidate = new Date(first);
        candidate.setDate(first.getDate() + offset);
        if (repeatDays.includes(candidate.getDay())) return candidate;
    }
    return first;
}
