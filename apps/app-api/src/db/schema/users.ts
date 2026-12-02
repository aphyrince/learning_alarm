import { sql } from 'drizzle-orm';
import {
    check,
    index,
    pgEnum,
    pgTable,
    timestamp,
    uniqueIndex,
    uuid,
    varchar,
} from 'drizzle-orm/pg-core';
import { createdAt, updatedAt } from './common.js';

export const userRoleEnum = pgEnum('user_role', ['user', 'admin']);

export const users = pgTable(
    'users',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        name: varchar('name', { length: 64 }).notNull(),
        normalizedName: varchar('normalized_name', { length: 64 }).notNull(),
        email: varchar('email', { length: 254 }),
        passwordHash: varchar('password_hash', { length: 255 }),
        emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
        role: userRoleEnum('role').notNull().default('user'),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
        deletedAt: timestamp('deleted_at', { withTimezone: true }),
    },
    (table) => [
        uniqueIndex('users_normalized_name_uq').on(table.normalizedName),
        uniqueIndex('users_active_email_uq')
            .on(sql`lower(${table.email})`)
            .where(sql`${table.email} IS NOT NULL AND ${table.deletedAt} IS NULL`),
        index('users_deleted_at_idx').on(table.deletedAt),
        check('users_name_not_empty', sql`length(trim(${table.name})) > 0`),
        check(
            'users_normalized_name_not_empty',
            sql`length(trim(${table.normalizedName})) > 0`,
        ),
    ],
);

export const userSettings = pgTable(
    'user_settings',
    {
        userId: uuid('user_id')
            .primaryKey()
            .references(() => users.id, { onDelete: 'cascade' }),
        theme: varchar('theme', { length: 16 }).notNull().default('system'),
        fontSize: varchar('font_size', { length: 16 }).notNull().default('medium'),
        language: varchar('language', { length: 16 }).notNull().default('ko'),
        updatedAt: updatedAt(),
    },
    (table) => [
        check('user_settings_theme_valid', sql`${table.theme} IN ('system', 'dark', 'light')`),
        check('user_settings_font_size_valid', sql`${table.fontSize} IN ('medium', 'large')`),
    ],
);

export const sessions = pgTable(
    'sessions',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
        revokedAt: timestamp('revoked_at', { withTimezone: true }),
        createdAt: createdAt(),
    },
    (table) => [index('sessions_user_expires_idx').on(table.userId, table.expiresAt)],
);
