import { z } from 'zod';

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
