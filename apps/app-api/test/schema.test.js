import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getTableName } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import * as schema from '../dist/db/schema/index.js';

const tables = [
    schema.users,
    schema.authRateLimits,
    schema.authAccounts,
    schema.authChallenges,
    schema.emailTokens,
    schema.pendingSignups,
    schema.userSettings,
    schema.sessions,
    schema.alarms,
    schema.alarmRepeatDays,
    schema.questions,
    schema.questionAttempts,
    schema.questionRewardClaims,
    schema.questionGenerationJobs,
    schema.alarmSessions,
    schema.coinAccounts,
    schema.coinTransactions,
    schema.coinProducts,
    schema.coinProductVersions,
    schema.storeEvents,
    schema.refundReviews,
    schema.adminAuditLogs,
    schema.questionAttemptRewards,
    schema.payments,
    schema.alarmHistories,
    schema.notices,
    schema.outboxEvents,
];

test('Drizzle schema defines all planned PostgreSQL domain tables', () => {
    assert.deepEqual(
        tables.map(getTableName).sort(),
        [
            'admin_audit_logs',
            'alarm_histories',
            'alarm_repeat_days',
            'alarm_sessions',
            'alarms',
            'auth_accounts',
            'auth_challenges',
            'auth_rate_limits',
            'coin_accounts',
            'coin_product_versions',
            'coin_products',
            'coin_transactions',
            'email_tokens',
            'notices',
            'outbox_events',
            'payments',
            'pending_signups',
            'question_attempt_rewards',
            'question_attempts',
            'question_generation_jobs',
            'question_reward_claims',
            'questions',
            'refund_reviews',
            'sessions',
            'store_events',
            'user_settings',
            'users',
        ],
    );
});

test('payment schema constrains current product versions and refund recovery', () => {
    const versions = getTableConfig(schema.coinProductVersions);
    const refunds = getTableConfig(schema.refundReviews);
    assert.ok(versions.indexes.some((entry) => entry.config.name === 'coin_product_versions_current_uq' && entry.config.unique));
    assert.ok(refunds.checks.some((entry) => entry.name === 'refund_reviews_recovered_valid'));
    assert.equal(schema.payments.priceMinor.notNull, false);
});

test('coin ledger schema has idempotency, source uniqueness, and balance constraints', () => {
    const config = getTableConfig(schema.coinTransactions);

    assert.ok(
        config.uniqueConstraints.some(
            (constraint) => constraint.name === 'coin_transactions_user_key_uq',
        ),
    );
    assert.ok(
        config.indexes.some(
            (index) =>
                index.config.name === 'coin_transactions_source_uq' && index.config.unique,
        ),
    );
    assert.ok(config.checks.some((check) => check.name === 'coin_transactions_amount_nonzero'));
    assert.ok(config.checks.some((check) => check.name === 'coin_transactions_balance_nonnegative'));
});

test('auth accounts enforce provider and user uniqueness', () => {
    const accounts = getTableConfig(schema.authAccounts);
    assert.ok(accounts.uniqueConstraints.some((constraint) => constraint.name === 'auth_accounts_provider_id_uq'));
    assert.ok(accounts.uniqueConstraints.some((constraint) => constraint.name === 'auth_accounts_user_provider_uq'));
    assert.equal(schema.users.passwordHash.notNull, false);
});

test('attempt and reward claims are uniquely tied to prevent duplicate rewards', () => {
    const attempts = getTableConfig(schema.questionAttempts);
    const rewardClaims = getTableConfig(schema.questionRewardClaims);

    assert.ok(
        attempts.indexes.some(
            (index) =>
                index.config.name === 'question_attempts_alarm_session_uq' &&
                index.config.unique,
        ),
    );
    assert.ok(
        rewardClaims.primaryKeys.some(
            (primaryKey) => primaryKey.name === 'question_reward_claims_user_question_pk',
        ),
    );
});
