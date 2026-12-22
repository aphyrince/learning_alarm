import AsyncStorage from '@react-native-async-storage/async-storage';
import { z } from 'zod';
import type Question from './types/Question';

// 알람별로 서버에서 준비가 끝난 문제를 기기에 저장해 둔다. 알람이 울리면 네트워크 없이 바로 문제를 낸다.
// 정답과 해설은 저장하지 않는다(서버도 풀이 전에는 보내지 않는다).
const key = 'LEARNING_ALARM_PREPARED_QUESTIONS_V1';
// 이미 알람에 쓴 준비 ID. 풀이를 제출하기 전까지 서버가 같은 준비를 돌려주므로 다시 저장하지 않게 막는다.
const consumedKey = 'LEARNING_ALARM_CONSUMED_PREPARATIONS_V1';
const MAX_CONSUMED = 50;

const entrySchema = z.object({
    preparationId: z.string().uuid(),
    // 문제를 만든 알람 설정. 알람이 울릴 때의 설정과 같아야 쓴다.
    settingsKey: z.string(),
    question: z.object({
        id: z.string(),
        topic: z.string(),
        prompt: z.string(),
        question: z.string(),
        selections: z.array(z.string()),
        difficulty: z.string(),
        createdAt: z.string(),
    }),
    savedAt: z.number(),
});
const collectionSchema = z.record(z.string(), entrySchema);

export type PreparedQuestion = z.infer<typeof entrySchema>;

const entryKey = (userId: string, alarmId: string) => `${userId}:${alarmId}`;

let queue: Promise<unknown> = Promise.resolve();
function serialized<T>(operation: () => Promise<T>): Promise<T> {
    const result = queue.then(operation);
    queue = result.catch(() => undefined);
    return result;
}

async function readAll(): Promise<Record<string, PreparedQuestion>> {
    const stored = await AsyncStorage.getItem(key);
    if (stored === null) return {};
    const parsed = collectionSchema.safeParse(JSON.parse(stored));
    // 형식이 맞지 않는 저장 값은 버리고 서버에서 다시 받는다.
    return parsed.success ? parsed.data : {};
}

async function writeAll(all: Record<string, PreparedQuestion>) {
    await AsyncStorage.setItem(key, JSON.stringify(all));
}

async function readConsumed(): Promise<string[]> {
    const stored = await AsyncStorage.getItem(consumedKey);
    const parsed = z.array(z.string()).safeParse(stored === null ? [] : JSON.parse(stored));
    return parsed.success ? parsed.data : [];
}

export function savePreparedQuestion(
    userId: string,
    alarmId: string,
    input: { preparationId: string; settingsKey: string; question: Question },
): Promise<void> {
    return serialized(async () => {
        if ((await readConsumed()).includes(input.preparationId)) return;
        const all = await readAll();
        const previous = all[entryKey(userId, alarmId)];
        if (
            previous?.preparationId === input.preparationId &&
            previous.question.id === input.question.id &&
            previous.settingsKey === input.settingsKey
        )
            return;
        const { answer: _answer, explanation: _explanation, ...question } = input.question;
        all[entryKey(userId, alarmId)] = {
            preparationId: input.preparationId,
            settingsKey: input.settingsKey,
            question: { ...question, createdAt: input.question.createdAt.toISOString() },
            savedAt: Date.now(),
        };
        await writeAll(all);
    });
}

export function getPreparedQuestion(
    userId: string,
    alarmId: string,
): Promise<PreparedQuestion | undefined> {
    return serialized(async () => (await readAll())[entryKey(userId, alarmId)]);
}

// preparationId를 주면 그 준비일 때만 지운다. 더 새로 받은 문제를 지우지 않기 위해서다.
export function removePreparedQuestion(
    userId: string,
    alarmId: string,
    preparationId?: string,
): Promise<void> {
    return serialized(async () => {
        const all = await readAll();
        const current = all[entryKey(userId, alarmId)];
        if (!current || (preparationId && current.preparationId !== preparationId)) return;
        delete all[entryKey(userId, alarmId)];
        await writeAll(all);
    });
}

// 알람에 쓴 문제를 지우고, 같은 준비가 다시 저장되지 않도록 기록한다.
export function consumePreparedQuestion(
    userId: string,
    alarmId: string,
    preparationId: string,
): Promise<void> {
    return serialized(async () => {
        const consumed = (await readConsumed()).filter((id) => id !== preparationId);
        consumed.push(preparationId);
        await AsyncStorage.setItem(consumedKey, JSON.stringify(consumed.slice(-MAX_CONSUMED)));
        const all = await readAll();
        if (all[entryKey(userId, alarmId)]?.preparationId !== preparationId) return;
        delete all[entryKey(userId, alarmId)];
        await writeAll(all);
    });
}

export const toQuestion = (entry: PreparedQuestion): Question => ({
    ...entry.question,
    createdAt: new Date(entry.question.createdAt),
});
