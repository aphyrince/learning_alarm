import { request } from '@/lib/api/request';
import { parseUser } from './session/schemas';

export async function signup(name: string, password: string, email?: string) {
    const response = await request('/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            name,
            password,
            ...(email === undefined ? {} : { email }),
        }),
    });

    const result: unknown = await response.json();

    return parseUser(result);
}
