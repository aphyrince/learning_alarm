import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import { authRateLimits } from '../../db/schema/auth-rate-limits.js';
import { authAccounts } from '../../db/schema/auth-accounts.js';
import { coinAccounts } from '../../db/schema/coins.js';
import { sessions, userSettings, users } from '../../db/schema/users.js';
import { HttpError } from '../../lib/http-error.js';
import type { PublicUser } from '../users/schemas.js';

export interface NewUserRecord {
    name: string;
    normalizedName: string;
    email?: string;
    passwordHash: string;
}

export interface LoginUserRecord extends PublicUser {
    passwordHash: string | null;
}

export function createAuthRepository(db: AppDatabase) {
    return {
        async consumeRateLimit(
            keyHash: string,
            limit: number,
            windowMs: number,
            now: Date,
        ): Promise<boolean> {
            const expiredBefore = new Date(now.getTime() - windowMs);
            const expiresAt = new Date(now.getTime() + windowMs);
            const resetWindow = sql`${authRateLimits.windowStartedAt} <= ${expiredBefore}`;
            const [bucket] = await db
                .insert(authRateLimits)
                .values({
                    keyHash,
                    windowStartedAt: now,
                    attempts: 1,
                    expiresAt,
                })
                .onConflictDoUpdate({
                    target: authRateLimits.keyHash,
                    set: {
                        attempts: sql`CASE WHEN ${resetWindow} THEN 1 ELSE ${authRateLimits.attempts} + 1 END`,
                        windowStartedAt: sql`CASE WHEN ${resetWindow} THEN ${now} ELSE ${authRateLimits.windowStartedAt} END`,
                        expiresAt: sql`CASE WHEN ${resetWindow} THEN ${expiresAt} ELSE ${authRateLimits.expiresAt} END`,
                        updatedAt: now,
                    },
                })
                .returning({ attempts: authRateLimits.attempts });

            return (bucket?.attempts ?? limit + 1) <= limit;
        },

        async createUser(input: NewUserRecord): Promise<PublicUser> {
            const inserted = await db.transaction(async (tx) => {
                const [user] = await tx
                    .insert(users)
                    .values({
                        name: input.name,
                        normalizedName: input.normalizedName,
                        email: input.email ?? null,
                        passwordHash: input.passwordHash,
                    })
                    .onConflictDoNothing()
                    .returning({
                        id: users.id,
                        name: users.name,
                        email: users.email,
                        createdAt: users.createdAt,
                    });

                if (!user) return undefined;

                await tx.insert(userSettings).values({ userId: user.id });
                await tx.insert(coinAccounts).values({ userId: user.id });
                await tx.insert(authAccounts).values({
                    userId: user.id,
                    provider: 'email',
                    providerAccountId: user.id,
                });
                return user;
            });

            if (!inserted) {
                throw new HttpError(
                    409,
                    'ACCOUNT_EXISTS',
                    'An account with these details already exists.',
                );
            }

            return {
                id: inserted.id,
                name: inserted.name,
                ...(inserted.email === null ? {} : { email: inserted.email }),
                createdAt: inserted.createdAt,
            };
        },

        async findUserForLogin(normalizedName: string): Promise<LoginUserRecord | null> {
            const [user] = await db
                .select({
                    id: users.id,
                    name: users.name,
                    email: users.email,
                    createdAt: users.createdAt,
                    passwordHash: users.passwordHash,
                })
                .from(users)
                .where(and(eq(users.normalizedName, normalizedName), isNull(users.deletedAt)))
                .limit(1);

            if (!user) return null;

            return {
                id: user.id,
                name: user.name,
                ...(user.email === null ? {} : { email: user.email }),
                createdAt: user.createdAt,
                passwordHash: user.passwordHash,
            };
        },

        async createSession(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
            await db.insert(sessions).values({ userId, tokenHash, expiresAt });
        },

        async revokeSession(tokenHash: string, now: Date): Promise<boolean> {
            const [session] = await db
                .update(sessions)
                .set({ revokedAt: now })
                .where(
                    and(
                        eq(sessions.tokenHash, tokenHash),
                        isNull(sessions.revokedAt),
                        gt(sessions.expiresAt, now),
                    ),
                )
                .returning({ id: sessions.id });

            return session !== undefined;
        },

        async findActiveSession(
            tokenHash: string,
            now: Date,
        ): Promise<{ userId: string; role: 'user' | 'admin' } | null> {
            const [row] = await db
                .select({ userId: users.id, role: users.role })
                .from(sessions)
                .innerJoin(users, eq(sessions.userId, users.id))
                .where(
                    and(
                        eq(sessions.tokenHash, tokenHash),
                        isNull(sessions.revokedAt),
                        gt(sessions.expiresAt, now),
                        isNull(users.deletedAt),
                    ),
                )
                .limit(1);

            return row ?? null;
        },
    };
}

export type AuthRepository = ReturnType<typeof createAuthRepository>;
