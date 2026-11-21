import { z } from 'zod';
import type User from '../../types/User';

const dateString = z.string().refine((value) => !Number.isNaN(Date.parse(value)));
const token = z.string().min(1);

export const userResponseSchema = z.object({
    id: z.string(),
    name: z.string(),
    email: z.string().optional(),
    createdAt: z.string(),
});

export const sessionSchema = z.object({
    token,
    userId: z.string().min(1),
    expiresAt: dateString,
});

export const loginResponseSchema = z.object({
    token,
    expiresAt: dateString,
    user: z.unknown().refine((value) => value !== undefined),
});

export type Session = z.infer<typeof sessionSchema>;

export function isExpired(expiresAt: string): boolean {
    return Date.parse(expiresAt) <= Date.now();
}

export function parseSession(value: unknown): Session {
    const result = sessionSchema.safeParse(value);
    if (!result.success) throw new Error('저장된 세션이 유효하지 않습니다.');
    return result.data;
}

export function parseLoginResponse(value: unknown) {
    const result = loginResponseSchema.safeParse(value);
    if (!result.success || isExpired(result.data.expiresAt)) {
        throw new Error('유효하지 않은 로그인 응답입니다.');
    }
    return result.data;
}

export function parseUser(value: unknown): User {
    const result = userResponseSchema.safeParse(value);
    if (!result.success) throw new Error('유효하지 않은 사용자 응답입니다.');

    const createdAt = new Date(result.data.createdAt);
    if (Number.isNaN(createdAt.getTime())) {
        throw new Error('유효하지 않은 사용자 생성 시각입니다.');
    }
    return {
        id: result.data.id,
        name: result.data.name,
        ...(result.data.email !== undefined ? { email: result.data.email } : {}),
        createdAt,
    };
}
