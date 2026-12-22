import { request } from '@/lib/api/request';
import { runBeforeLogout } from './logoutHooks';
import { clearSession, readSession, withSessionLock } from './session/session';

export async function logout(): Promise<void> {
    await withSessionLock(async () => {
        const session = await readSession();
        if (!session) {
            await clearSession();
            throw new Error('로그인 세션이 없습니다.');
        }

        // 다른 사람이 이 기기로 로그인하기 전에 이전 사용자의 푸시를 끊는다.
        await runBeforeLogout(session.token);
        try {
            await request('/auth/logout', {
                method: 'POST',
                headers: { Authorization: `Bearer ${session.token}` },
            });
        } finally {
            await clearSession();
        }
    });
}
