import { clearUserCache } from '../../queries/user.cache';
import { parseSession, type Session } from './schemas';
import { readStoredSession, removeStoredSession, writeStoredSession } from './storage';

export type { Session } from './schemas';

let sessionQueue: Promise<void> = Promise.resolve();

// 세션을 변경하는 작업이 겹치지 않도록 순서대로 실행.
export function withSessionLock<T>(operation: () => Promise<T>): Promise<T> {
    const result = sessionQueue.then(operation);
    sessionQueue = result.then(
        () => undefined,
        () => undefined,
    );
    return result;
}

// 세션 조회
export async function readSession(): Promise<Session | null> {
    const stored = await readStoredSession();
    if (stored === null) return null;
    const value: unknown = JSON.parse(stored);
    return parseSession(value);
}

// 세션 저장
export async function saveSession(session: Session): Promise<void> {
    await clearUserCache();
    await writeStoredSession(JSON.stringify(session));
}

// 세션 삭제
export async function clearSession(cancelQueries = true): Promise<void> {
    await clearUserCache(cancelQueries);
    await removeStoredSession();
}

// 요청 당시의 토큰과 현재 저장된 토큰이 같을 때만 삭제.
export async function clearSessionIfCurrent(token: string): Promise<void> {
    await withSessionLock(async () => {
        const current = await readSession();
        if (current?.token === token) await clearSession(false);
    });
}
