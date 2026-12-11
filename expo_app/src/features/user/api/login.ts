import { request } from '@/lib/api/request';
import { parseLoginResponse, parseUser } from './session/schemas';
import { saveSession, withSessionLock } from './session/session';
import { queryClient } from '../../../lib/storage/queryClient';
import { userKeys } from '../queries/user.keys';

export async function login(email: string, password: string) {
    const user = await withSessionLock(async () => {
        const response = await request('/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password }),
        });

        const result = parseLoginResponse(await response.json());
        const user = parseUser(result.user);

        await saveSession({
            token: result.token,
            userId: user.id,
            expiresAt: result.expiresAt,
        });

        return user;
    });

    queryClient.setQueryData(userKeys.current(), user);
    queryClient.invalidateQueries({ queryKey: userKeys.all });

    return user;
}
