import { createHash, randomBytes, randomInt } from 'node:crypto';
import { HttpError } from '../../lib/http-error.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import type { PublicUser } from '../users/schemas.js';
import type { AuthRepository } from './repository.js';
import type { EmailProvider } from './email-provider.js';
import type { EmailRepository } from './email-repository.js';

const dummyHash = hashPassword('constant-time-invalid-password-change');

export const emailVerificationPolicy = {
    codeLength: 6,
    codeTtlSeconds: 10 * 60,
    resendCooldownSeconds: 60,
    maxAttempts: 5,
    attemptWindowSeconds: 10 * 60,
} as const;

function hash(value: string) {
    return createHash('sha256').update(value).digest('hex');
}

function codeHash(userId: string, code: string, purpose: 'verify' | 'reset' = 'verify') {
    return hash(`${purpose}-code:${userId}:${code}`);
}

function signupCodeHash(email: string, code: string) {
    return hash(`signup-code:${email}:${code}`);
}

function normalizeName(name: string): string {
    return name.trim().normalize('NFKC').toLowerCase();
}

function newCode() {
    return randomInt(0, 10 ** emailVerificationPolicy.codeLength)
        .toString()
        .padStart(emailVerificationPolicy.codeLength, '0');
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

    async function insertCode(
        userId: string,
        email: string,
        purpose: 'verify' | 'reset',
        expectedPasswordHash?: string,
    ) {
        // The code is stored only as a user-bound hash; a duplicate hash retries with a new code.
        for (let attempt = 0; attempt < 3; attempt++) {
            const code = newCode();
            let inserted: boolean;
            try {
                inserted = await options.repository.insertToken({
                    userId,
                    email,
                    purpose,
                    tokenHash: codeHash(userId, code, purpose),
                    expiresAt: new Date(
                        now().getTime() + emailVerificationPolicy.codeTtlSeconds * 1000,
                    ),
                    ...(expectedPasswordHash === undefined ? {} : { expectedPasswordHash }),
                });
            } catch {
                continue;
            }
            if (!inserted)
                throw new HttpError(
                    409,
                    'EMAIL_CHANGED',
                    'Account email changed; retry the request.',
                );
            return code;
        }
        throw new HttpError(503, 'EMAIL_DELIVERY_UNAVAILABLE', 'Email delivery is unavailable.');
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
        const code = await insertCode(userId, email, purpose, expectedPasswordHash);
        try {
            await options.provider.send({
                to: email,
                purpose,
                token,
                code,
            });
        } catch {
            throw new HttpError(
                503,
                'EMAIL_DELIVERY_UNAVAILABLE',
                'Email delivery is unavailable.',
            );
        }
    }

    return {
        async startSignup(
            input: { name: string; password: string; email: string },
            ip: string,
        ): Promise<{ email: string }> {
            await limit(`signup:${ip}`);
            if (!options.provider) {
                throw new HttpError(
                    503,
                    'EMAIL_DELIVERY_UNAVAILABLE',
                    'Email delivery is unavailable.',
                );
            }

            const name = input.name.trim();
            const email = input.email.trim().toLowerCase();
            const passwordHash = await hashPassword(input.password);
            const code = newCode();
            const timestamp = now();
            await options.authRepository.createPendingSignup({
                name,
                normalizedName: normalizeName(name),
                email,
                passwordHash,
                codeHash: signupCodeHash(email, code),
                expiresAt: new Date(
                    timestamp.getTime() + emailVerificationPolicy.codeTtlSeconds * 1000,
                ),
                now: timestamp,
            });

            try {
                await options.provider.send({
                    to: email,
                    purpose: 'verify',
                    token: randomBytes(32).toString('base64url'),
                    code,
                });
            } catch {
                throw new HttpError(
                    503,
                    'EMAIL_DELIVERY_UNAVAILABLE',
                    'Email delivery is unavailable.',
                );
            }
            return { email };
        },
        async completeSignup(email: string, code: string, ip: string): Promise<PublicUser> {
            const normalizedEmail = email.trim().toLowerCase();
            await limit(`signup-verify-ip:${ip}`);
            await limit(`signup-verify-email:${normalizedEmail}`);
            if (
                !(await options.authRepository.consumeRateLimit(
                    hash(`signup-verify-code:${normalizedEmail}`),
                    emailVerificationPolicy.maxAttempts,
                    emailVerificationPolicy.attemptWindowSeconds * 1000,
                    now(),
                ))
            ) {
                throw new HttpError(
                    429,
                    'TOO_MANY_CODE_ATTEMPTS',
                    'Too many incorrect codes. Try again later.',
                );
            }
            const user = await options.authRepository.completePendingSignup(
                normalizedEmail,
                signupCodeHash(normalizedEmail, code),
                now(),
            );
            if (!user) {
                throw new HttpError(400, 'INVALID_EMAIL_CODE', 'Invalid or expired email code.');
            }
            return user;
        },
        async resend(userId: string, ip: string) {
            await limit(`email-resend:${ip}:${userId}`);
            const user = await options.repository.findUser(userId);
            if (!user || !user.email)
                throw new HttpError(409, 'EMAIL_REQUIRED', 'An email address is required.');
            if (user.emailVerifiedAt) return;
            if (!options.provider) {
                throw new HttpError(
                    503,
                    'EMAIL_DELIVERY_UNAVAILABLE',
                    'Email delivery is unavailable.',
                );
            }
            if (
                !(await options.authRepository.consumeRateLimit(
                    hash(`email-resend-cooldown:${user.id}`),
                    1,
                    emailVerificationPolicy.resendCooldownSeconds * 1000,
                    now(),
                ))
            ) {
                throw new HttpError(429, 'RESEND_COOLDOWN', 'Wait before requesting another code.');
            }
            await send(user.id, user.email, 'verify');
        },
        async status(userId: string) {
            const user = await options.repository.findUser(userId);
            if (!user) throw new HttpError(404, 'USER_NOT_FOUND', 'User not found.');
            return {
                email: user.email,
                verified: user.emailVerifiedAt != null,
                deliveryAvailable: options.provider !== undefined,
            };
        },
        async verifyCode(userId: string, code: string, ip: string) {
            await limit(`email-verify-code-ip:${ip}`);
            if (
                !(await options.authRepository.consumeRateLimit(
                    hash(`email-verify-code:${userId}`),
                    emailVerificationPolicy.maxAttempts,
                    emailVerificationPolicy.attemptWindowSeconds * 1000,
                    now(),
                ))
            ) {
                throw new HttpError(
                    429,
                    'TOO_MANY_CODE_ATTEMPTS',
                    'Too many incorrect codes. Try again later.',
                );
            }
            if (
                !(await options.repository.consumeToken({
                    tokenHash: codeHash(userId, code),
                    purpose: 'verify',
                    now: now(),
                }))
            ) {
                throw new HttpError(400, 'INVALID_EMAIL_CODE', 'Invalid or expired email code.');
            }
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
        async resetWithCode(email: string, code: string, newPassword: string, ip: string) {
            const normalizedEmail = email.trim().toLowerCase();
            await limit(`password-reset-confirm:${ip}`);
            if (
                !(await options.authRepository.consumeRateLimit(
                    hash(`password-reset-code:${normalizedEmail}`),
                    emailVerificationPolicy.maxAttempts,
                    emailVerificationPolicy.attemptWindowSeconds * 1000,
                    now(),
                ))
            ) {
                throw new HttpError(
                    429,
                    'TOO_MANY_CODE_ATTEMPTS',
                    'Too many incorrect codes. Try again later.',
                );
            }
            // Hash before the lookup so unknown emails take about as long as known ones.
            const newPasswordHash = await hashPassword(newPassword);
            const user = await options.repository.findVerifiedPasswordUserByEmail(normalizedEmail);
            if (
                !user ||
                !(await options.repository.consumeToken({
                    tokenHash: codeHash(user.id, code, 'reset'),
                    purpose: 'reset',
                    now: now(),
                    newPasswordHash,
                }))
            ) {
                throw new HttpError(400, 'INVALID_EMAIL_CODE', 'Invalid or expired email code.');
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
