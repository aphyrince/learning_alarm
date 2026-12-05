import { createHash, randomBytes } from 'node:crypto';
import { HttpError } from '../../lib/http-error.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import type { AuthRepository } from './repository.js';
import type { EmailProvider } from './email-provider.js';
import type { EmailRepository } from './email-repository.js';

const dummyHash = hashPassword('constant-time-invalid-password-change');

function hash(value: string) {
    return createHash('sha256').update(value).digest('hex');
}

export function createEmailService(options: {
    repository: EmailRepository;
    authRepository: AuthRepository;
    provider?: EmailProvider;
    now?: () => Date;
}) {
    const now = options.now ?? (() => new Date());

    async function limit(key: string) {
        if (
            !(await options.authRepository.consumeRateLimit(hash(key), 10, 60 * 60 * 1000, now()))
        ) {
            throw new HttpError(429, 'RATE_LIMITED', 'Too many authentication attempts.');
        }
    }

    async function send(
        userId: string,
        email: string,
        purpose: 'verify' | 'reset',
        expectedPasswordHash?: string,
    ) {
        if (!options.provider) {
            throw new HttpError(
                503,
                'EMAIL_DELIVERY_UNAVAILABLE',
                'Email delivery is unavailable.',
            );
        }
        const token = randomBytes(32).toString('base64url');
        const ttl = purpose === 'verify' ? 24 * 60 * 60 * 1000 : 30 * 60 * 1000;
        const inserted = await options.repository.insertToken({
            userId,
            email,
            purpose,
            tokenHash: hash(token),
            expiresAt: new Date(now().getTime() + ttl),
            ...(expectedPasswordHash === undefined ? {} : { expectedPasswordHash }),
        });
        if (!inserted)
            throw new HttpError(409, 'EMAIL_CHANGED', 'Account email changed; retry the request.');
        try {
            await options.provider.send({ to: email, purpose, token });
        } catch {
            throw new HttpError(
                503,
                'EMAIL_DELIVERY_UNAVAILABLE',
                'Email delivery is unavailable.',
            );
        }
    }

    return {
        async resend(userId: string, ip: string) {
            await limit(`email-resend:${ip}:${userId}`);
            const user = await options.repository.findUser(userId);
            if (!user || !user.email)
                throw new HttpError(409, 'EMAIL_REQUIRED', 'An email address is required.');
            if (!user.emailVerifiedAt) await send(user.id, user.email, 'verify');
        },
        async verify(token: string, ip: string) {
            await limit(`email-verify:${ip}`);
            if (
                !(await options.repository.consumeToken({
                    tokenHash: hash(token),
                    purpose: 'verify',
                    now: now(),
                }))
            ) {
                throw new HttpError(400, 'INVALID_EMAIL_TOKEN', 'Invalid or expired email token.');
            }
        },
        async requestReset(email: string, ip: string) {
            const normalizedEmail = email.trim().toLowerCase();
            await limit(`password-reset-ip:${ip}`);
            await limit(`password-reset-email:${normalizedEmail}`);
            if (!options.provider) {
                throw new HttpError(
                    503,
                    'EMAIL_DELIVERY_UNAVAILABLE',
                    'Email delivery is unavailable.',
                );
            }
            const user = await options.repository.findVerifiedPasswordUserByEmail(normalizedEmail);
            if (user?.email && user.passwordHash)
                await send(user.id, user.email, 'reset', user.passwordHash);
        },
        async reset(token: string, newPassword: string, ip: string) {
            await limit(`password-reset-confirm:${ip}`);
            const newPasswordHash = await hashPassword(newPassword);
            if (
                !(await options.repository.consumeToken({
                    tokenHash: hash(token),
                    purpose: 'reset',
                    now: now(),
                    newPasswordHash,
                }))
            ) {
                throw new HttpError(400, 'INVALID_EMAIL_TOKEN', 'Invalid or expired email token.');
            }
        },
        async change(userId: string, oldPassword: string, newPassword: string, ip: string) {
            await limit(`password-change:${ip}:${userId}`);
            const user = await options.repository.findUser(userId);
            const valid = await verifyPassword(
                oldPassword,
                user?.passwordHash ?? (await dummyHash),
            );
            if (!user?.passwordHash || !valid) {
                throw new HttpError(400, 'INVALID_CREDENTIALS', 'Invalid password.');
            }
            const newHash = await hashPassword(newPassword);
            if (
                !(await options.repository.changePassword(
                    userId,
                    user.passwordHash,
                    newHash,
                    now(),
                ))
            ) {
                throw new HttpError(
                    409,
                    'PASSWORD_CHANGED',
                    'Password changed; retry with the current password.',
                );
            }
        },
    };
}

export type EmailService = ReturnType<typeof createEmailService>;
