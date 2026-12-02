import { createHash, randomBytes } from 'node:crypto';
import { HttpError } from '../../lib/http-error.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import type { PublicUser } from '../users/schemas.js';
import type { AuthRepository } from './repository.js';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SIGNUP_LIMIT = 10;
const SIGNUP_WINDOW_MS = 60 * 60 * 1000;
const LOGIN_LIMIT = 5;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const dummyHash = hashPassword('constant-time-invalid-user-password');

function normalizeName(name: string): string {
    return name.trim().normalize('NFKC').toLowerCase();
}

function hashRateLimitKey(key: string): string {
    return createHash('sha256').update(key).digest('hex');
}

function hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
}

export function createAuthService(repository: AuthRepository, now: () => Date = () => new Date()) {
    async function issueSession(user: PublicUser, timestamp: Date) {
        const token = randomBytes(32).toString('base64url');
        const expiresAt = new Date(timestamp.getTime() + SESSION_TTL_MS);
        await repository.createSession(user.id, hashToken(token), expiresAt);
        return { token, expiresAt, user };
    }

    return {
        issueSession(user: PublicUser) {
            return issueSession(user, now());
        },

        async signup(
            input: { name: string; password: string; email?: string },
            ipAddress: string,
        ): Promise<PublicUser> {
            const timestamp = now();
            const keyHash = hashRateLimitKey(`signup:${ipAddress}`);
            if (
                !(await repository.consumeRateLimit(
                    keyHash,
                    SIGNUP_LIMIT,
                    SIGNUP_WINDOW_MS,
                    timestamp,
                ))
            ) {
                throw new HttpError(429, 'RATE_LIMITED', 'Too many account creation attempts.');
            }

            const name = input.name.trim();
            const email = input.email?.trim();
            const passwordHash = await hashPassword(input.password);

            return repository.createUser({
                name,
                normalizedName: normalizeName(name),
                ...(email ? { email } : {}),
                passwordHash,
            });
        },

        async login(
            input: { name: string; password: string },
            ipAddress: string,
        ): Promise<{ token: string; expiresAt: Date; user: PublicUser }> {
            const timestamp = now();
            const normalizedName = normalizeName(input.name);
            const keyHash = hashRateLimitKey(`login:${ipAddress}:${normalizedName}`);
            if (
                !(await repository.consumeRateLimit(
                    keyHash,
                    LOGIN_LIMIT,
                    LOGIN_WINDOW_MS,
                    timestamp,
                ))
            ) {
                throw new HttpError(429, 'RATE_LIMITED', 'Too many login attempts.');
            }

            const account = await repository.findUserForLogin(normalizedName);
            const validPassword = await verifyPassword(
                input.password,
                account?.passwordHash ?? (await dummyHash),
            );
            if (!account || !account.passwordHash || !validPassword) {
                throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid name or password.');
            }

            return issueSession(
                {
                    id: account.id,
                    name: account.name,
                    ...(account.email === undefined ? {} : { email: account.email }),
                    createdAt: account.createdAt,
                },
                timestamp,
            );
        },

        async logout(token: string): Promise<void> {
            const revoked = await repository.revokeSession(hashToken(token), now());
            if (!revoked) {
                throw new HttpError(401, 'INVALID_SESSION', 'Invalid or expired session.');
            }
        },

        async authenticate(token: string): Promise<{ userId: string; role: 'user' | 'admin' }> {
            const session = await repository.findActiveSession(hashToken(token), now());
            if (!session) {
                throw new HttpError(401, 'INVALID_SESSION', 'Invalid or expired session.');
            }
            return session;
        },
    };
}

export type AuthService = ReturnType<typeof createAuthService>;
