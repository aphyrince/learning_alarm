import { request } from '@/lib/api/request';

const post = (path: string, body: Record<string, string>) =>
    request(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });

// 가입 여부를 알 수 없도록 서버는 등록되지 않은 이메일에도 같은 응답을 준다.
export async function requestPasswordReset(email: string): Promise<void> {
    await post('/v1/auth/password/reset/request', { email });
}

export async function resetPassword(input: {
    email: string;
    code: string;
    newPassword: string;
}): Promise<void> {
    await post('/v1/auth/password/reset/verify-code', input);
}
