import { ApiError, request } from './utils';
import { isExpired, parseUser } from './session/schemas';
import { clearSessionIfCurrent, readSession, withSessionLock } from './session/session';

// 사용자 조회
export async function getUser() {
    const session = await withSessionLock(readSession);
    if (!session) throw new Error('로그인 세션이 없습니다.');

    if (isExpired(session.expiresAt)) {
        await clearSessionIfCurrent(session.token);

        throw new Error('로그인 세션이 만료되었습니다.');
    }

    try {
        const response = await request(`/users/${encodeURIComponent(session.userId)}`, {
            method: 'GET',
            headers: { Authorization: `Bearer ${session.token}` },
        });

        const result: unknown = await response.json();

        return parseUser(result);
    } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
            await clearSessionIfCurrent(session.token);
        }

        throw error;
    }
}
