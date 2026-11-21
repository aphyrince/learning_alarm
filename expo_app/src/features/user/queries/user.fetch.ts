import { getUser } from '../api/user';
import { isExpired } from '../api/session/schemas';
import { clearSession, readSession, withSessionLock } from '../api/session/session';
import { restoreUserCache, saveUserCache } from './user.cache';

export async function fetchCurrentUser(signal: AbortSignal) {
    const session = await withSessionLock(async () => {
        const current = await readSession();
        if (!current) throw new Error('로그인 세션이 없습니다.');
        if (isExpired(current.expiresAt)) {
            await clearSession(false);
            throw new Error('로그인 세션이 만료되었습니다.');
        }
        await restoreUserCache(current.userId, signal);
        return current;
    });

    if (signal.aborted) throw new Error('사용자 조회가 취소되었습니다.');
    const user = await getUser();
    await withSessionLock(async () => {
        const current = await readSession();
        if (signal.aborted || !current || current.token !== session.token) {
            throw new Error('사용자 조회 중 세션이 변경되었거나 만료되었습니다.');
        }
        if (isExpired(current.expiresAt)) {
            await clearSession(false);
            throw new Error('로그인 세션이 만료되었습니다.');
        }
        if (user.id !== current.userId) {
            throw new Error('사용자 정보가 세션과 일치하지 않습니다.');
        }
        await saveUserCache(user);
    });
    return user;
}
