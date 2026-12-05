import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import { emailTokens } from '../../db/schema/auth-accounts.js';
import { sessions, users } from '../../db/schema/users.js';

type TokenPurpose = 'verify' | 'reset';

export function createEmailRepository(db: AppDatabase) {
    return {
        async findUser(userId: string) {
            const [user] = await db
                .select({
                    id: users.id,
                    email: users.email,
                    emailVerifiedAt: users.emailVerifiedAt,
                    passwordHash: users.passwordHash,
                })
                .from(users)
                .where(and(eq(users.id, userId), isNull(users.deletedAt)))
                .limit(1);
            return user ?? null;
        },
        async findVerifiedPasswordUserByEmail(email: string) {
            const [user] = await db
                .select({ id: users.id, email: users.email, passwordHash: users.passwordHash })
                .from(users)
                .where(
                    and(
                        sql`lower(${users.email}) = lower(${email})`,
                        sql`${users.emailVerifiedAt} IS NOT NULL`,
                        sql`${users.passwordHash} IS NOT NULL`,
                        isNull(users.deletedAt),
                    ),
                )
                .limit(1);
            return user ?? null;
        },
        async insertToken(input: {
            userId: string;
            email: string;
            purpose: TokenPurpose;
            tokenHash: string;
            expiresAt: Date;
            expectedPasswordHash?: string;
        }) {
            return db.transaction(async (tx) => {
                const [user] = await tx
                    .select({
                        email: users.email,
                        emailVerifiedAt: users.emailVerifiedAt,
                        passwordHash: users.passwordHash,
                    })
                    .from(users)
                    .where(and(eq(users.id, input.userId), isNull(users.deletedAt)))
                    .for('update');
                if (
                    !user ||
                    user.email !== input.email ||
                    (input.purpose === 'reset' &&
                        (!user.emailVerifiedAt ||
                            !user.passwordHash ||
                            user.passwordHash !== input.expectedPasswordHash))
                )
                    return false;
                await tx.insert(emailTokens).values({
                    userId: input.userId,
                    email: input.email,
                    purpose: input.purpose,
                    tokenHash: input.tokenHash,
                    expiresAt: input.expiresAt,
                });
                return true;
            });
        },
        async consumeToken(input: {
            tokenHash: string;
            purpose: TokenPurpose;
            now: Date;
            newPasswordHash?: string;
        }): Promise<boolean> {
            return db.transaction(async (tx) => {
                const [token] = await tx
                    .select({
                        id: emailTokens.id,
                        userId: emailTokens.userId,
                        email: emailTokens.email,
                    })
                    .from(emailTokens)
                    .where(
                        and(
                            eq(emailTokens.tokenHash, input.tokenHash),
                            eq(emailTokens.purpose, input.purpose),
                            isNull(emailTokens.consumedAt),
                            gt(emailTokens.expiresAt, input.now),
                        ),
                    )
                    .limit(1);
                if (!token) return false;
                const [user] = await tx
                    .select({
                        id: users.id,
                        email: users.email,
                        passwordHash: users.passwordHash,
                        emailVerifiedAt: users.emailVerifiedAt,
                    })
                    .from(users)
                    .where(and(eq(users.id, token.userId), isNull(users.deletedAt)))
                    .for('update');
                if (
                    !user ||
                    user.email !== token.email ||
                    (input.purpose === 'reset' && (!user.passwordHash || !user.emailVerifiedAt))
                )
                    return false;
                const [consumed] = await tx
                    .update(emailTokens)
                    .set({ consumedAt: input.now })
                    .where(
                        and(
                            eq(emailTokens.id, token.id),
                            isNull(emailTokens.consumedAt),
                            gt(emailTokens.expiresAt, input.now),
                        ),
                    )
                    .returning({ id: emailTokens.id });
                if (!consumed) return false;
                if (input.purpose === 'verify') {
                    await tx
                        .update(users)
                        .set({ emailVerifiedAt: input.now, updatedAt: input.now })
                        .where(eq(users.id, user.id));
                } else {
                    if (!input.newPasswordHash) throw new Error('Reset password hash is required.');
                    await tx
                        .update(users)
                        .set({ passwordHash: input.newPasswordHash, updatedAt: input.now })
                        .where(eq(users.id, user.id));
                    await tx
                        .update(sessions)
                        .set({ revokedAt: input.now })
                        .where(and(eq(sessions.userId, user.id), isNull(sessions.revokedAt)));
                }
                await tx
                    .update(emailTokens)
                    .set({ consumedAt: input.now })
                    .where(
                        and(
                            eq(emailTokens.userId, user.id),
                            eq(emailTokens.purpose, input.purpose),
                            isNull(emailTokens.consumedAt),
                        ),
                    );
                return true;
            });
        },
        async changePassword(
            userId: string,
            oldHash: string,
            newHash: string,
            now: Date,
        ): Promise<boolean> {
            return db.transaction(async (tx) => {
                const [user] = await tx
                    .update(users)
                    .set({ passwordHash: newHash, updatedAt: now })
                    .where(
                        and(
                            eq(users.id, userId),
                            isNull(users.deletedAt),
                            eq(users.passwordHash, oldHash),
                        ),
                    )
                    .returning({ id: users.id });
                if (!user) return false;
                await tx
                    .update(sessions)
                    .set({ revokedAt: now })
                    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
                await tx
                    .update(emailTokens)
                    .set({ consumedAt: now })
                    .where(
                        and(
                            eq(emailTokens.userId, userId),
                            eq(emailTokens.purpose, 'reset'),
                            isNull(emailTokens.consumedAt),
                        ),
                    );
                return true;
            });
        },
    };
}

export type EmailRepository = ReturnType<typeof createEmailRepository>;
