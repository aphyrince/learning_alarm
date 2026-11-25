import { authorizedRequest } from '@/lib/api/authorizedRequest';
import { clearSession } from './session/session';

// 서버가 계정과 모든 세션을 삭제하므로, 성공하면 기기의 세션도 함께 지운다.
export async function deleteAccount(): Promise<void> {
    await authorizedRequest((session) => `/users/${encodeURIComponent(session.userId)}`, {
        method: 'DELETE',
    });

    await clearSession();
}
