import { parseUser, request } from './utils';
import { loginResponseSchema } from './session/schemas';
import { saveSession, withSessionLock } from './session/session';

export async function login(name: string, password: string) {
    return withSessionLock(async () => {
        const response = await request('/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, password }),
        });

        const result = loginResponseSchema.safeParse(await response.json());
        if (
            !result.success ||
            Date.parse(result.data.expiresAt) <= Date.now()
        ) {
            throw new Error('유효하지 않은 로그인 응답입니다.');
        }

        const user = parseUser(result.data.user);

        await saveSession({
            token: result.data.token,
            userId: user.id,
            expiresAt: result.data.expiresAt,
        });

        return user;
    });
}
