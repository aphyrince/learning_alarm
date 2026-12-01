import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, timestamp, varchar } from 'drizzle-orm/pg-core';
import { updatedAt } from './common.js';

export const authRateLimits = pgTable(
    'auth_rate_limits',
    {
        keyHash: varchar('key_hash', { length: 64 }).primaryKey(),
        windowStartedAt: timestamp('window_started_at', { withTimezone: true }).notNull(),
        attempts: integer('attempts').notNull(),
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
        updatedAt: updatedAt(),
    },
    (table) => [
        index('auth_rate_limits_expires_idx').on(table.expiresAt),
        check('auth_rate_limits_attempts_positive', sql`${table.attempts} > 0`),
    ],
);
