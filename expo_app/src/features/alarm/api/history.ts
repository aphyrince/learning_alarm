import { authorizedRequest } from '@/lib/api/authorizedRequest';
import type AlarmHistory from '../types/AlarmHistory';
import { parseAlarmHistory, parseAlarmHistoryList } from './schemas';

export interface AlarmHistoryInput {
    alarmId: string;
    questionId: string;
    result: string;
    startedAt: Date;
    completedAt: Date;
}

export async function getAlarmHistory(limit = 50, skip = 0): Promise<AlarmHistory[]> {
    const response = await authorizedRequest(
        (session) =>
            `/alarm-history?userId=${encodeURIComponent(session.userId)}&limit=${limit}&skip=${skip}`,
    );

    return parseAlarmHistoryList(await response.json());
}

// userId는 서버가 토큰 소유자와 같은지 확인하므로 세션의 값을 사용한다.
export async function createAlarmHistory(input: AlarmHistoryInput): Promise<AlarmHistory> {
    const response = await authorizedRequest('/alarm-history', (session) => ({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            ...input,
            userId: session.userId,
            startedAt: input.startedAt.toISOString(),
            completedAt: input.completedAt.toISOString(),
        }),
    }));

    return parseAlarmHistory(await response.json());
}
