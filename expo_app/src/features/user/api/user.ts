import { authorizedRequest } from '@/lib/api/authorizedRequest';
import { parseUser } from './session/schemas';

// 사용자 조회
export async function getUser() {
    const response = await authorizedRequest(
        (session) => `/users/${encodeURIComponent(session.userId)}`,
        { method: 'GET' },
    );

    const result: unknown = await response.json();

    return parseUser(result);
}
