import { ApiError, request } from '@/lib/api/request';
import { clearSession, readSession, withSessionLock } from './session/session';

export async function logout(): Promise<void> {
    await withSessionLock(async () => {
        const session = await readSession();
        if (!session) throw new Error('로그인 세션이 없습니다.');

        try {
            await request('/auth/logout', {
                method: 'POST',
                headers: { Authorization: `Bearer ${session.token}` },
            });
        } catch (error) {
            if (error instanceof ApiError && error.status === 401) {
                await clearSession();
            }

            throw error;
        }

        await clearSession();
    });
}
