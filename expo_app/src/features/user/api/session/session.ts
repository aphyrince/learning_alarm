import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { z } from 'zod';
import { sessionSchema } from './schemas';

// IOS/Android : expo-secure-store 에 저장해 앱을 다시 열어도 사용가능.
// 웹 : 메모리에만 저장하므로 페이지를 새로고침하면 로그아웃.

// 로그인 후 아래 세 가지를 하나의 세션으로 저장.
export type Session = z.infer<typeof sessionSchema>;

const sessionKey = 'user_session';
let webSession: string | null = null;
let sessionQueue: Promise<void> = Promise.resolve();

function requireBrowser(): void {
    if (typeof window === 'undefined') {
        throw new Error('웹 세션은 브라우저에서만 사용할 수 있습니다.');
    }
}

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
    if (Platform.OS === 'web') requireBrowser();

    const stored =
        Platform.OS === 'web'
            ? webSession
            : await SecureStore.getItemAsync(sessionKey);

    if (stored === null) return null;

    const value: unknown = JSON.parse(stored);
    const result = sessionSchema.safeParse(value);
    if (!result.success) {
        throw new Error('저장된 세션이 유효하지 않습니다.');
    }

    return result.data;
}

// 세션 저장
export async function saveSession(session: Session): Promise<void> {
    const stored = JSON.stringify(session);
    if (Platform.OS === 'web') {
        requireBrowser();
        webSession = stored;
    } else {
        await SecureStore.setItemAsync(sessionKey, stored);
    }
}

// 세션 삭제
export async function clearSession(): Promise<void> {
    if (Platform.OS === 'web') {
        requireBrowser();
        webSession = null;
    } else {
        await SecureStore.deleteItemAsync(sessionKey);
    }
}

// 요청 당시의 토큰과 현재 저장된 토큰이 같을 때만 삭제.
export async function clearSessionIfCurrent(token: string): Promise<void> {
    await withSessionLock(async () => {
        const current = await readSession();
        if (current?.token === token) await clearSession();
    });
}
