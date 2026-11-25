import { z } from 'zod';
import { dateSchema, parseWith } from '@/lib/api/schema';
import type AlarmHistory from '../types/AlarmHistory';

const alarmHistorySchema = z.object({
    id: z.string(),
    alarmId: z.string(),
    userId: z.string(),
    questionId: z.string(),
    result: z.string(),
    startedAt: dateSchema,
    completedAt: dateSchema,
});

export const parseAlarmHistory = parseWith<AlarmHistory>(
    alarmHistorySchema,
    '유효하지 않은 알람 기록 응답입니다.',
);
export const parseAlarmHistoryList = parseWith<AlarmHistory[]>(
    z.array(alarmHistorySchema),
    '유효하지 않은 알람 기록 목록 응답입니다.',
);
