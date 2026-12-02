import { and, eq, isNull } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import type { AppDatabase } from '../../db/client.js';
import { sessions, userSettings, users } from '../../db/schema/users.js';
import { authAccounts, authChallenges, emailTokens } from '../../db/schema/auth-accounts.js';
import type { PublicUser } from './schemas.js';

export function createUserRepository(db: AppDatabase) {
    return {
        async getById(userId: string): Promise<PublicUser | null> {
            const [user] = await db
                .select({
                    id: users.id,
                    name: users.name,
                    email: users.email,
                    createdAt: users.createdAt,
                })
                .from(users)
                .where(and(eq(users.id, userId), isNull(users.deletedAt)))
                .limit(1);

            if (!user) return null;
            return {
                id: user.id,
                name: user.name,
                ...(user.email === null ? {} : { email: user.email }),
                createdAt: user.createdAt,
            };
        },

        async anonymize(userId: string, now: Date): Promise<boolean> {
            return db.transaction(async (tx) => {
                const [user] = await tx
                    .select({ id: users.id })
                    .from(users)
                    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
                    .limit(1);
                if (!user) return false;

                const deletedName = `deleted-${user.id}`;
                await tx
                    .update(users)
                    .set({
                        name: deletedName,
                        normalizedName: deletedName,
                        email: null,
                        passwordHash: `disabled:${randomBytes(32).toString('hex')}`,
                        role: 'user',
                        deletedAt: now,
                        updatedAt: now,
                    })
                    .where(eq(users.id, userId));
                await tx
                    .update(sessions)
                    .set({ revokedAt: now })
                    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
                await tx.delete(userSettings).where(eq(userSettings.userId, userId));
                await tx.delete(authAccounts).where(eq(authAccounts.userId, userId));
                await tx.delete(authChallenges).where(eq(authChallenges.userId, userId));
                await tx.delete(emailTokens).where(eq(emailTokens.userId, userId));

                return true;
            });
        },
    };
}

export type UserRepository = ReturnType<typeof createUserRepository>;
