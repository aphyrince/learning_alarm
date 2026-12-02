import { sql } from 'drizzle-orm';
import {
    bigint,
    check,
    index,
    integer,
    pgEnum,
    pgTable,
    timestamp,
    unique,
    uniqueIndex,
    uuid,
    varchar,
} from 'drizzle-orm/pg-core';
import { createdAt, updatedAt } from './common.js';
import { users } from './users.js';
import { questionAttempts } from './questions.js';

export const coinTransactionTypeEnum = pgEnum('coin_transaction_type', [
    'charge',
    'spend',
    'reward',
    'refund',
    'adjustment',
]);
export const paymentStatusEnum = pgEnum('payment_status', [
    'pending',
    'succeeded',
    'failed',
    'refunded',
]);

export const coinAccounts = pgTable(
    'coin_accounts',
    {
        userId: uuid('user_id')
            .primaryKey()
            .references(() => users.id, { onDelete: 'restrict' }),
        balance: bigint('balance', { mode: 'number' }).notNull().default(0),
        updatedAt: updatedAt(),
    },
    (table) => [
        check('coin_accounts_balance_nonnegative', sql`${table.balance} >= 0`),
        check('coin_accounts_balance_bounded', sql`${table.balance} <= 1000000000`),
    ],
);

export const coinTransactions = pgTable(
    'coin_transactions',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'restrict' }),
        amount: bigint('amount', { mode: 'number' }).notNull(),
        type: coinTransactionTypeEnum('type').notNull(),
        description: varchar('description', { length: 200 }).notNull(),
        idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
        sourceType: varchar('source_type', { length: 40 }),
        sourceId: uuid('source_id'),
        balanceAfter: bigint('balance_after', { mode: 'number' }).notNull(),
        createdAt: createdAt(),
    },
    (table) => [
        unique('coin_transactions_user_key_uq').on(table.userId, table.idempotencyKey),
        uniqueIndex('coin_transactions_source_uq')
            .on(table.sourceType, table.sourceId)
            .where(sql`${table.sourceId} IS NOT NULL`),
        index('coin_transactions_user_created_idx').on(table.userId, table.createdAt, table.id),
        check('coin_transactions_amount_nonzero', sql`${table.amount} <> 0`),
        check('coin_transactions_balance_nonnegative', sql`${table.balanceAfter} >= 0`),
        check(
            'coin_transactions_description_not_empty',
            sql`length(trim(${table.description})) > 0`,
        ),
    ],
);

export const payments = pgTable(
    'payments',
    {
        id: uuid('id').primaryKey().defaultRandom(),
        userId: uuid('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'restrict' }),
        provider: varchar('provider', { length: 40 }).notNull(),
        providerTransactionId: varchar('provider_transaction_id', { length: 200 }),
        productId: varchar('product_id', { length: 80 }).notNull(),
        priceMinor: integer('price_minor'),
        coinAmount: bigint('coin_amount', { mode: 'number' }).notNull(),
        productName: varchar('product_name', { length: 120 }),
        storeProductId: varchar('store_product_id', { length: 255 }),
        store: varchar('store', { length: 32 }),
        currency: varchar('currency', { length: 3 }),
        revenueCatAppUserId: varchar('revenuecat_app_user_id', { length: 255 }),
        environment: varchar('environment', { length: 32 }),
        purchasedAt: timestamp('purchased_at', { withTimezone: true }),
        status: paymentStatusEnum('status').notNull().default('pending'),
        idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
        coinTransactionId: uuid('coin_transaction_id').references(() => coinTransactions.id, {
            onDelete: 'restrict',
        }),
        createdAt: createdAt(),
        updatedAt: updatedAt(),
    },
    (table) => [
        unique('payments_user_key_uq').on(table.userId, table.idempotencyKey),
        uniqueIndex('payments_provider_transaction_uq')
            .on(table.provider, table.providerTransactionId)
            .where(sql`${table.providerTransactionId} IS NOT NULL`),
        uniqueIndex('payments_coin_transaction_uq')
            .on(table.coinTransactionId)
            .where(sql`${table.coinTransactionId} IS NOT NULL`),
        index('payments_user_created_idx').on(table.userId, table.createdAt),
        check('payments_price_nonnegative', sql`${table.priceMinor} >= 0`),
        check('payments_coin_amount_positive', sql`${table.coinAmount} > 0`),
    ],
);

export const questionAttemptRewards = pgTable(
    'question_attempt_rewards',
    {
        questionAttemptId: uuid('question_attempt_id')
            .primaryKey()
            .references(() => questionAttempts.id, { onDelete: 'restrict' }),
        coinTransactionId: uuid('coin_transaction_id')
            .notNull()
            .unique()
            .references(() => coinTransactions.id, { onDelete: 'restrict' }),
        createdAt: createdAt(),
    },
);
