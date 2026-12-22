import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { parseAttempt, parseQuestion } from './api/schemas';
import type Question from './types/Question';
import type QuestionAttempt from './types/QuestionAttempt';

// 푼 문제와 가장 최근 풀이. 기기에 저장해 두고 기록 화면은 이것만 읽는다.
export interface QuestionRecord {
    question: Question;
    attempt: QuestionAttempt;
}

type UserRecords = Record<string, QuestionRecord>;

interface RecordState {
    // 사용자별로 문제 ID에 기록을 연결한다. 아직 저장소에서 읽지 않은 사용자는 값이 없다.
    recordsByUser: Record<string, UserRecords | undefined>;
}

// 기록이 많아져도 한 값이 커지지 않도록 문제마다 따로 저장한다.
const PREFIX = 'LEARNING_ALARM_RECORD_V1';
const recordPrefix = (userId: string) => `${PREFIX}:${userId}:`;
// 서버의 예전 기록까지 모두 받았는지 표시한다.
const syncedKey = (userId: string) => `LEARNING_ALARM_RECORDS_SYNCED_V1:${userId}`;

export const useRecordStore = create<RecordState>()(() => ({ recordsByUser: {} }));

const setUserRecords = (userId: string, records: UserRecords | undefined) =>
    useRecordStore.setState((state) => ({
        recordsByUser: { ...state.recordsByUser, [userId]: records },
    }));

function parseRecord(value: string): QuestionRecord | null {
    try {
        const { question, attempt } = JSON.parse(value);
        return { question: parseQuestion(question), attempt: parseAttempt(attempt) };
    } catch {
        // 형식이 맞지 않는 값은 건너뛰고 서버에서 다시 받는다.
        return null;
    }
}

const loading = new Map<string, Promise<void>>();

// 기기에 저장된 기록을 메모리로 읽는다. 사용자마다 한 번만 읽는다.
export function loadRecords(userId: string): Promise<void> {
    const current = loading.get(userId);
    if (current) return current;
    const task = (async () => {
        const prefix = recordPrefix(userId);
        const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(prefix));
        const records: UserRecords = {};
        for (const [, value] of keys.length > 0 ? await AsyncStorage.multiGet(keys) : []) {
            const record = value === null ? null : parseRecord(value);
            if (record) records[record.question.id] = record;
        }
        setUserRecords(userId, records);
    })();
    loading.set(userId, task);
    task.catch(() => loading.delete(userId));
    return task;
}

// 이미 같은 풀이나 더 최근 풀이를 저장했는지 확인한다.
export function hasRecord(userId: string, attempt: QuestionAttempt) {
    const saved = useRecordStore.getState().recordsByUser[userId]?.[attempt.questionId];
    return !!saved && saved.attempt.solvedAt >= attempt.solvedAt;
}

// 문제마다 가장 최근 풀이만 남긴다.
export async function saveRecords(userId: string, incoming: QuestionRecord[]): Promise<void> {
    await loadRecords(userId);
    const newer: UserRecords = {};
    for (const record of incoming) {
        const { attempt } = record;
        if (attempt.userId !== userId || hasRecord(userId, attempt)) continue;
        const previous = newer[attempt.questionId];
        if (!previous || previous.attempt.solvedAt < attempt.solvedAt)
            newer[attempt.questionId] = record;
    }
    const entries = Object.entries(newer);
    if (entries.length === 0) return;
    await AsyncStorage.multiSet(
        entries.map(([id, record]) => [`${recordPrefix(userId)}${id}`, JSON.stringify(record)]),
    );
    setUserRecords(userId, { ...useRecordStore.getState().recordsByUser[userId], ...newer });
}

export async function isFullySynced(userId: string): Promise<boolean> {
    return (await AsyncStorage.getItem(syncedKey(userId))) !== null;
}

export async function markFullySynced(userId: string): Promise<void> {
    await AsyncStorage.setItem(syncedKey(userId), '1');
}

// 계정을 삭제했을 때 그 사용자의 기록을 기기에서 지운다.
export async function removeRecords(userId: string): Promise<void> {
    const prefix = recordPrefix(userId);
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(prefix));
    await AsyncStorage.multiRemove([...keys, syncedKey(userId)]);
    loading.delete(userId);
    setUserRecords(userId, undefined);
}
