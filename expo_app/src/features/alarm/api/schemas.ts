import { z } from 'zod';
import type AlarmHistory from '../types/AlarmHistory';

const date = z.coerce.date().refine((value) => !Number.isNaN(value.getTime()));

export const alarmHistorySchema = z.object({
    id: z.string(),
    alarmId: z.string(),
    userId: z.string(),
    questionId: z.string(),
    result: z.string(),
    startedAt: date,
    completedAt: date,
});

export function parseAlarmHistory(value: unknown): AlarmHistory {
    const result = alarmHistorySchema.safeParse(value);
    if (!result.success) throw new Error('유효하지 않은 알람 기록 응답입니다.');
    return result.data;
}

export function parseAlarmHistoryList(value: unknown): AlarmHistory[] {
    const result = z.array(alarmHistorySchema).safeParse(value);
    if (!result.success) throw new Error('유효하지 않은 알람 기록 목록 응답입니다.');
    return result.data;
}
