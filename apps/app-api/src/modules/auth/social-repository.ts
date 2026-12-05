import { randomUUID } from 'node:crypto';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import { authAccounts, authChallenges } from '../../db/schema/auth-accounts.js';
import { coinAccounts } from '../../db/schema/coins.js';
import { userSettings, users } from '../../db/schema/users.js';
import { HttpError } from '../../lib/http-error.js';
import type { PublicUser } from '../users/schemas.js';
import type { SocialIdentity, SocialProviderName } from './social-provider.js';

type ChallengePurpose = 'login' | 'link';
type ProviderName = SocialProviderName | 'email';

function publicUser(user: {
    id: string;
    name: string;
    email: string | null;
    createdAt: Date;
}): PublicUser {
    return {
        id: user.id,
        name: user.name,
        ...(user.email === null ? {} : { email: user.email }),
        createdAt: user.createdAt,
    };
}

export function createSocialRepository(db: AppDatabase) {
    return {
        async createChallenge(input: {
            provider: SocialProviderName;
            purpose: ChallengePurpose;
            userId: string | null;
            proofHash: string;
            challengeHash: string;
            expiresAt: Date;
        }) {
            const [row] = await db
                .insert(authChallenges)
                .values(input)
                .returning({ id: authChallenges.id });
            if (!row) throw new Error('Challenge insert returned no row.');
            return row.id;
        },

        async consumeChallenge(input: {
            id: string;
            provider: SocialProviderName;
            purpose: ChallengePurpose;
            userId: string | null;
            proofHash: string;
            challengeHash: string;
            now: Date;
        }): Promise<boolean> {
            const [row] = await db
                .update(authChallenges)
                .set({ consumedAt: input.now })
                .where(
                    and(
                        eq(authChallenges.id, input.id),
                        eq(authChallenges.provider, input.provider),
                        eq(authChallenges.purpose, input.purpose),
                        input.userId === null
                            ? isNull(authChallenges.userId)
                            : eq(authChallenges.userId, input.userId),
                        eq(authChallenges.proofHash, input.proofHash),
                        eq(authChallenges.challengeHash, input.challengeHash),
                        isNull(authChallenges.consumedAt),
                        gt(authChallenges.expiresAt, input.now),
                    ),
                )
                .returning({ id: authChallenges.id });
            return row !== undefined;
        },

        async findOrCreateUser(identity: SocialIdentity): Promise<PublicUser> {
            return db.transaction(async (tx) => {
                const lockKey = `${identity.provider}:${identity.providerAccountId}`;
                await tx.execute(
                    sql`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`,
                );
                const [existing] = await tx
                    .select({
                        id: users.id,
                        name: users.name,
                        email: users.email,
                        createdAt: users.createdAt,
                    })
                    .from(authAccounts)
                    .innerJoin(users, eq(authAccounts.userId, users.id))
                    .where(
                        and(
                            eq(authAccounts.provider, identity.provider),
                            eq(authAccounts.providerAccountId, identity.providerAccountId),
                            isNull(users.deletedAt),
                        ),
                    )
                    .limit(1);
                if (existing) return publicUser(existing);

                const userId = randomUUID();
                const [created] = await tx
                    .insert(users)
                    .values({
                        id: userId,
                        name: identity.displayName ?? 'Social user',
                        normalizedName: `social-${userId}`,
                        passwordHash: null,
                    })
                    .returning({
                        id: users.id,
                        name: users.name,
                        email: users.email,
                        createdAt: users.createdAt,
                    });
                if (!created) throw new Error('Social user insert returned no row.');
                await tx.insert(userSettings).values({ userId });
                await tx.insert(coinAccounts).values({ userId });
                await tx.insert(authAccounts).values({
                    userId,
                    provider: identity.provider,
                    providerAccountId: identity.providerAccountId,
                    providerEmail: identity.email ?? null,
                });
                return publicUser(created);
            });
        },

        async listAccounts(userId: string) {
            return db
                .select({ provider: authAccounts.provider, createdAt: authAccounts.createdAt })
                .from(authAccounts)
                .where(eq(authAccounts.userId, userId));
        },

        async linkAccount(userId: string, identity: SocialIdentity): Promise<void> {
            await db.transaction(async (tx) => {
                const lockKey = `${identity.provider}:${identity.providerAccountId}`;
                await tx.execute(
                    sql`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`,
                );
                const [user] = await tx
                    .select({ id: users.id })
                    .from(users)
                    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
                    .for('update');
                if (!user) throw new HttpError(404, 'USER_NOT_FOUND', 'User not found.');
                const [existing] = await tx
                    .select({ userId: authAccounts.userId })
                    .from(authAccounts)
                    .where(
                        and(
                            eq(authAccounts.provider, identity.provider),
                            eq(authAccounts.providerAccountId, identity.providerAccountId),
                        ),
                    )
                    .limit(1);
                if (existing) {
                    if (existing.userId === userId) return;
                    throw new HttpError(409, 'ACCOUNT_LINKED', 'This account is already linked.');
                }
                const [sameProvider] = await tx
                    .select({ id: authAccounts.id })
                    .from(authAccounts)
                    .where(
                        and(
                            eq(authAccounts.userId, userId),
                            eq(authAccounts.provider, identity.provider),
                        ),
                    )
                    .limit(1);
                if (sameProvider)
                    throw new HttpError(
                        409,
                        'PROVIDER_ALREADY_LINKED',
                        'This provider is already linked.',
                    );
                await tx.insert(authAccounts).values({
                    userId,
                    provider: identity.provider,
                    providerAccountId: identity.providerAccountId,
                    providerEmail: identity.email ?? null,
                });
            });
        },

        async unlinkAccount(userId: string, provider: ProviderName): Promise<void> {
            await db.transaction(async (tx) => {
                const [user] = await tx
                    .select({ id: users.id })
                    .from(users)
                    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
                    .for('update');
                if (!user) throw new HttpError(404, 'USER_NOT_FOUND', 'User not found.');
                const accounts = await tx
                    .select({ id: authAccounts.id, provider: authAccounts.provider })
                    .from(authAccounts)
                    .where(eq(authAccounts.userId, userId));
                const account = accounts.find((item) => item.provider === provider);
                if (!account)
                    throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'Login method not found.');
                if (accounts.length <= 1)
                    throw new HttpError(
                        409,
                        'LAST_LOGIN_METHOD',
                        'The last login method cannot be removed.',
                    );
                await tx.delete(authAccounts).where(eq(authAccounts.id, account.id));
                if (provider === 'email') {
                    await tx
                        .update(users)
                        .set({ passwordHash: null, updatedAt: new Date() })
                        .where(eq(users.id, userId));
                }
            });
        },
    };
}

export type SocialRepository = ReturnType<typeof createSocialRepository>;
