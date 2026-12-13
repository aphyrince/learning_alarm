import { request } from '@/lib/api/request';
import { z } from 'zod';

const signupResponseSchema = z.object({ email: z.string().email() });

export async function signup(name: string, password: string, email: string) {
    const response = await request('/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            name,
            password,
            email,
        }),
    });

    const result: unknown = await response.json();

    const parsed = signupResponseSchema.safeParse(result);
    if (!parsed.success) throw new Error('유효하지 않은 회원가입 응답입니다.');
    return parsed.data;
}

export async function verifySignupCode(email: string, code: string): Promise<void> {
    await request('/v1/auth/signup/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code }),
    });
}
