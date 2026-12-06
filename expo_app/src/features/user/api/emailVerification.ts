import { z } from 'zod';
import { authorizedRequest } from '@/lib/api/authorizedRequest';
import { parseWith } from '@/lib/api/schema';

const emailStatusSchema = z.object({
    email: z.string().nullable(),
    verified: z.boolean(),
    deliveryAvailable: z.boolean(),
});

export type EmailStatus = z.infer<typeof emailStatusSchema>;

const parseEmailStatus = parseWith(emailStatusSchema, '유효하지 않은 이메일 인증 상태 응답입니다.');

export async function getEmailStatus(): Promise<EmailStatus> {
    const response = await authorizedRequest('/v1/auth/email/status', { method: 'GET' });
    return parseEmailStatus(await response.json());
}

// 서버가 새 인증번호를 만들어 메일로 보낸다.
export async function sendVerificationCode(): Promise<void> {
    await authorizedRequest('/v1/auth/email/resend', { method: 'POST' });
}

export async function verifyEmailCode(code: string): Promise<void> {
    await authorizedRequest('/v1/auth/email/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
    });
}
