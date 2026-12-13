import { z } from 'zod';
import { publicUserSchema } from '../users/schemas.js';

export const signupBodySchema = z
    .object({
        name: z.string().trim().min(1).max(64),
        password: z.string().min(8).max(128),
        email: z.string().trim().pipe(z.email().max(254)),
    })
    .strict();

export const loginBodySchema = z
    .object({
        email: z.string().trim().pipe(z.email().max(254)),
        password: z.string().min(1).max(128),
    })
    .strict();

export const signupResponseSchema = publicUserSchema;
export const signupInitiationResponseSchema = z.object({ email: z.email() });
export const signupVerificationBodySchema = z
    .object({
        email: z.string().trim().pipe(z.email().max(254)),
        code: z.string().regex(/^\d{6}$/),
    })
    .strict();

export const loginResponseSchema = z.object({
    token: z.string().min(1),
    expiresAt: z.date(),
    user: publicUserSchema,
});
