import { createHash, randomBytes } from 'node:crypto';

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function generateToken() {
    return randomBytes(32).toString('base64url');
}

// DB가 유출되어도 토큰을 그대로 쓸 수 없도록 해시만 저장한다.
export function hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
}

// "Authorization: Bearer <token>" 헤더에서 토큰을 꺼낸다.
export function getBearerToken(header: string | undefined) {
    const match = header?.match(/^Bearer (\S+)$/);
    return match?.[1];
}
