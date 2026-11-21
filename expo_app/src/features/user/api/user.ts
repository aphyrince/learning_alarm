import { ApiError, parseUser, request } from './utils';
import { clearSessionIfCurrent, readSession, withSessionLock } from './session';

// 사용자 조회

export async function getUser() {
    const session = await withSessionLock(readSession);
    if (!session) throw new Error('로그인 세션이 없습니다.');

    if (Date.parse(session.expiresAt) <= Date.now()) {
        await clearSessionIfCurrent(session.token);

        throw new Error('로그인 세션이 만료되었습니다.');
    }

    let response: Response;

    try {
        response = await request(
            `/users/${encodeURIComponent(session.userId)}`,
            {
                method: 'GET',
                headers: { Authorization: `Bearer ${session.token}` },
            },
        );
    } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
            await clearSessionIfCurrent(session.token);
        }

        throw error;
    }

    const result: unknown = await response.json();

    return parseUser(result);
}
