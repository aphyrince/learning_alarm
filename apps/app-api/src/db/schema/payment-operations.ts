import { sql } from 'drizzle-orm';
import {
    bigint,
    boolean,
    check,
    index,
    integer,
    jsonb,
    pgTable,
    text,
    timestamp,
    unique,
    uniqueIndex,
    uuid,
    varchar,
} from 'drizzle-orm/pg-core';
import { createdAt, updatedAt } from './common.js';
import { coinTransactions, payments } from './coins.js';
import { users } from './users.js';

export const coinProducts = pgTable(
    'coin_products',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        productCode: varchar('product_code', { length: 80 }).notNull().unique(),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => [check('coin_products_code_not_empty', sql`length(trim(${table.productCode})) > 0`)],
);

export const questionRequestPrices = pgTable(
    'question_request_prices',
    {
        id: uuid('id')
            .primaryKey()
            .default(sql`'00000000-0000-4000-8000-000000000001'::uuid`),
        price: integer('price').notNull(),
        penalty: integer('penalty').notNull(),
        updatedAt: updatedAt(),
    },
    (table) => [
        check(
            'question_request_prices_singleton',
            sql`${table.id} = '00000000-0000-4000-8000-000000000001'::uuid`,
        ),
        check(
            'question_request_prices_price_valid',
            sql`${table.price} >= 1 AND ${table.price} <= 1000000`,
        ),
        check(
            'question_request_prices_penalty_valid',
            sql`${table.penalty} >= 1 AND ${table.penalty} <= 1000000`,
        ),
    ],
);

export const coinProductVersions = pgTable(
    'coin_product_versions',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        productId: uuid('product_id')
            .notNull()
            .references(() => coinProducts.id, { onDelete: 'restrict' }),
        name: varchar('name', { length: 120 }).notNull(),
        description: text('description').notNull(),
        coinAmount: bigint('coin_amount', { mode: 'number' }).notNull(),
        appleProductId: varchar('apple_product_id', { length: 255 }),
        googleProductId: varchar('google_product_id', { length: 255 }),
        isActive: boolean('is_active').notNull().default(false),
        displayOrder: integer('display_order').notNull().default(0),
        validFrom: timestamp('valid_from', { withTimezone: true }).notNull(),
        validUntil: timestamp('valid_until', { withTimezone: true }),
        createdAt: createdAt(),
    },
    (table) => [
        unique('coin_product_versions_product_start_uq').on(table.productId, table.validFrom),
        uniqueIndex('coin_product_versions_current_uq')
            .on(table.productId)
            .where(sql`${table.validUntil} IS NULL`),
        uniqueIndex('coin_product_versions_current_apple_uq')
            .on(table.appleProductId)
            .where(sql`${table.validUntil} IS NULL AND ${table.appleProductId} IS NOT NULL`),
        uniqueIndex('coin_product_versions_current_google_uq')
            .on(table.googleProductId)
            .where(sql`${table.validUntil} IS NULL AND ${table.googleProductId} IS NOT NULL`),
        index('coin_product_versions_validity_idx').on(table.productId, table.validFrom),
        check('coin_product_versions_name_not_empty', sql`length(trim(${table.name})) > 0`),
        check('coin_product_versions_amount_positive', sql`${table.coinAmount} > 0`),
        check(
            'coin_product_versions_valid_interval',
            sql`${table.validUntil} IS NULL OR ${table.validUntil} > ${table.validFrom}`,
        ),
    ],
);

export const revenueCatEvents = pgTable(
    'revenuecat_events',
    {
        eventId: varchar('event_id', { length: 255 }).primaryKey(),
        eventType: varchar('event_type', { length: 100 }).notNull(),
        environment: varchar('environment', { length: 32 }),
        store: varchar('store', { length: 32 }),
        transactionId: varchar('transaction_id', { length: 255 }),
        eventAt: timestamp('event_at', { withTimezone: true }).notNull(),
        payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
        status: varchar('status', { length: 24 }).notNull(),
        processedAt: timestamp('processed_at', { withTimezone: true }),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => [
        index('revenuecat_events_status_created_idx').on(table.status, table.createdAt),
        index('revenuecat_events_transaction_idx').on(table.store, table.transactionId),
        check(
            'revenuecat_events_status_valid',
            sql`${table.status} IN ('pending', 'processed', 'review', 'ignored')`,
        ),
    ],
);

export const refundReviews = pgTable(
    'refund_reviews',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        paymentId: uuid('payment_id')
            .notNull()
            .unique()
            .references(() => payments.id, { onDelete: 'restrict' }),
        eventId: varchar('event_id', { length: 255 })
            .notNull()
            .references(() => revenueCatEvents.eventId, { onDelete: 'restrict' }),
        refundCoins: bigint('refund_coins', { mode: 'number' }).notNull(),
        balanceAtRefund: bigint('balance_at_refund', { mode: 'number' }).notNull(),
        recoveredCoins: bigint('recovered_coins', { mode: 'number' }).notNull().default(0),
        status: varchar('status', { length: 24 }).notNull(),
        reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'restrict' }),
        reviewReason: text('review_reason'),
        reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
        coinTransactionId: uuid('coin_transaction_id')
            .unique()
            .references(() => coinTransactions.id, { onDelete: 'restrict' }),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => [
        index('refund_reviews_status_created_idx').on(table.status, table.createdAt),
        check('refund_reviews_amount_positive', sql`${table.refundCoins} > 0`),
        check('refund_reviews_balance_nonnegative', sql`${table.balanceAtRefund} >= 0`),
        check(
            'refund_reviews_recovered_valid',
            sql`${table.recoveredCoins} >= 0 AND ${table.recoveredCoins} <= ${table.refundCoins}`,
        ),
        check(
            'refund_reviews_status_valid',
            sql`${table.status} IN ('pending', 'approved', 'rejected', 'automatic', 'reversed')`,
        ),
    ],
);

export const adminAuditLogs = pgTable(
    'admin_audit_logs',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        actorUserId: uuid('actor_user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'restrict' }),
        action: varchar('action', { length: 80 }).notNull(),
        targetType: varchar('target_type', { length: 80 }).notNull(),
        targetId: uuid('target_id').notNull(),
        reason: text('reason').notNull(),
        details: jsonb('details').$type<Record<string, unknown>>().notNull(),
        createdAt: createdAt(),
    },
    (table) => [
        index('admin_audit_logs_target_idx').on(table.targetType, table.targetId, table.createdAt),
        index('admin_audit_logs_actor_idx').on(table.actorUserId, table.createdAt),
        check('admin_audit_logs_reason_not_empty', sql`length(trim(${table.reason})) > 0`),
    ],
);
