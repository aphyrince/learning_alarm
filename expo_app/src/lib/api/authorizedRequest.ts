import { isExpired, type Session } from '@/features/user/api/session/schemas';
import {
    clearSessionIfCurrent,
    readSession,
    withSessionLock,
} from '@/features/user/api/session/session';
import { ApiError, request } from './request';

// 저장된 세션의 토큰을 Authorization 헤더에 담아 요청한다.
// 세션이 없거나 만료되면 요청하지 않고, 서버가 401을 반환하면 세션을 삭제한다.
export async function authorizedRequest(
    path: string | ((session: Session) => string),
    options: RequestInit | ((session: Session) => RequestInit) = {},
): Promise<Response> {
    const session = await withSessionLock(readSession);
    if (!session) throw new Error('로그인 세션이 없습니다.');

    if (isExpired(session.expiresAt)) {
        await clearSessionIfCurrent(session.token);

        throw new Error('로그인 세션이 만료되었습니다.');
    }

    try {
        const init = typeof options === 'function' ? options(session) : options;
        return await request(typeof path === 'function' ? path(session) : path, {
            ...init,
            headers: { ...init.headers, Authorization: `Bearer ${session.token}` },
        });
    } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
            await clearSessionIfCurrent(session.token);
        }

        throw error;
    }
}
