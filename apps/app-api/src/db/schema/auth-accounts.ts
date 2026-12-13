import { sql } from 'drizzle-orm';
import {
    check,
    index,
    pgEnum,
    pgTable,
    timestamp,
    unique,
    uuid,
    varchar,
} from 'drizzle-orm/pg-core';
import { createdAt, updatedAt } from './common.js';
import { users } from './users.js';

export const authProviderEnum = pgEnum('auth_provider', ['email', 'apple', 'google', 'naver']);

export const authAccounts = pgTable(
    'auth_accounts',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        provider: authProviderEnum('provider').notNull(),
        providerAccountId: varchar('provider_account_id', { length: 255 }).notNull(),
        providerEmail: varchar('provider_email', { length: 254 }),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => [
        unique('auth_accounts_provider_id_uq').on(table.provider, table.providerAccountId),
        unique('auth_accounts_user_provider_uq').on(table.userId, table.provider),
        check(
            'auth_accounts_provider_id_not_empty',
            sql`length(trim(${table.providerAccountId})) > 0`,
        ),
    ],
);

export const authChallenges = pgTable(
    'auth_challenges',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        provider: authProviderEnum('provider').notNull(),
        purpose: varchar('purpose', { length: 16 }).notNull(),
        userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
        proofHash: varchar('proof_hash', { length: 64 }).notNull(),
        challengeHash: varchar('challenge_hash', { length: 64 }).notNull(),
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
        consumedAt: timestamp('consumed_at', { withTimezone: true }),
        createdAt: createdAt(),
    },
    (table) => [
        index('auth_challenges_expires_idx').on(table.expiresAt),
        check(
            'auth_challenges_provider_valid',
            sql`${table.provider} IN ('apple', 'google', 'naver')`,
        ),
        check(
            'auth_challenges_purpose_valid',
            sql`(${table.purpose} = 'login' AND ${table.userId} IS NULL) OR (${table.purpose} = 'link' AND ${table.userId} IS NOT NULL)`,
        ),
    ],
);

export const emailTokens = pgTable(
    'email_tokens',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        purpose: varchar('purpose', { length: 16 }).notNull(),
        email: varchar('email', { length: 254 }).notNull(),
        tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
        consumedAt: timestamp('consumed_at', { withTimezone: true }),
        createdAt: createdAt(),
    },
    (table) => [
        index('email_tokens_user_purpose_idx').on(table.userId, table.purpose),
        index('email_tokens_expires_idx').on(table.expiresAt),
        check('email_tokens_purpose_valid', sql`${table.purpose} IN ('verify', 'reset')`),
    ],
);

export const pendingSignups = pgTable(
    'pending_signups',
    {
        email: varchar('email', { length: 254 }).primaryKey(),
        name: varchar('name', { length: 64 }).notNull(),
        normalizedName: varchar('normalized_name', { length: 64 }).notNull(),
        passwordHash: varchar('password_hash', { length: 255 }).notNull(),
        codeHash: varchar('code_hash', { length: 64 }).notNull(),
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => [
        index('pending_signups_expires_idx').on(table.expiresAt),
        check('pending_signups_name_not_empty', sql`length(trim(${table.name})) > 0`),
        check(
            'pending_signups_normalized_name_not_empty',
            sql`length(trim(${table.normalizedName})) > 0`,
        ),
    ],
);
