import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../dist/config/env.js';

test('App API config provides safe development defaults', () => {
    assert.deepEqual(
        loadConfig({
            DATABASE_URL:
                'postgresql://test:test@localhost:5432/test',
        }),
        {
            NODE_ENV: 'development',
            HOST: '127.0.0.1',
            PORT: 3001,
            DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
            DATABASE_MAX_CONNECTIONS: 1,
            DATABASE_IDLE_TIMEOUT_MS: 10000,
            DATABASE_CONNECT_TIMEOUT_MS: 10000,
            ALARM_PENALTY_COINS: 100,
            QUESTION_CORRECT_REWARD_COINS: 0,
            AI_QUESTION_API_URL: 'http://127.0.0.1:3002',
            AI_QUESTION_API_TIMEOUT_MS: 120000,
            QUESTION_GENERATION_JOB_TTL_HOURS: 24,
            LOG_LEVEL: 'info',
            SOCIAL_AUTH_MODE: 'disabled',
            EMAIL_DELIVERY_MODE: 'disabled',
            REVENUECAT_MODE: 'disabled',
            MOCK_COIN_PURCHASES: 'disabled',
            LOCAL_QUESTION_WORKER: 'disabled',
        },
    );
});

test('mock coin purchases require explicit development mode and a loopback database', () => {
    const config = { DATABASE_URL: 'postgresql://test:test@localhost:5432/test', MOCK_COIN_PURCHASES: 'enabled' };
    assert.doesNotThrow(() => loadConfig(config));
    assert.throws(() => loadConfig({ ...config, NODE_ENV: 'test' }), /MOCK_COIN_PURCHASES/);
    assert.throws(() => loadConfig({ ...config, DATABASE_URL: 'postgresql://test:test@remote.example/test' }), /MOCK_COIN_PURCHASES/);
});

test('local question worker requires a local development database and service token', () => {
    const config = { DATABASE_URL: 'postgresql://test:test@localhost:5432/test', LOCAL_QUESTION_WORKER: 'enabled' };
    assert.throws(() => loadConfig(config), /LOCAL_QUESTION_WORKER/);
    const valid = { ...config, AI_SERVICE_TOKEN: 'a'.repeat(32) };
    assert.doesNotThrow(() => loadConfig(valid));
    assert.throws(() => loadConfig({ ...valid, NODE_ENV: 'test' }), /LOCAL_QUESTION_WORKER/);
    assert.throws(() => loadConfig({ ...valid, DATABASE_URL: 'postgresql://test:test@remote.example/test' }), /LOCAL_QUESTION_WORKER/);
});

test('RevenueCat sandbox requires explicit webhook and application configuration', () => {
    const base = { DATABASE_URL: 'postgresql://test:test@localhost:5432/test', REVENUECAT_MODE: 'sandbox' };
    assert.throws(() => loadConfig(base), /REVENUECAT_WEBHOOK_AUTH|REVENUECAT_APP_IDS/);
    assert.throws(() => loadConfig({ ...base, REVENUECAT_WEBHOOK_AUTH: 'a'.repeat(32), REVENUECAT_APP_IDS: 'app, ' }), /REVENUECAT_APP_IDS/);
    assert.doesNotThrow(() => loadConfig({ ...base, REVENUECAT_WEBHOOK_AUTH: 'a'.repeat(32), REVENUECAT_APP_IDS: 'app' }));
    assert.throws(() => loadConfig({
        ...base, NODE_ENV: 'production', REVENUECAT_WEBHOOK_AUTH: 'a'.repeat(32), REVENUECAT_APP_IDS: 'app',
        AI_SERVICE_TOKEN: 's'.repeat(48), CRON_SECRET: 'c'.repeat(48),
    }), /REVENUECAT_MODE/);
});

test('social authentication rejects production mock and incomplete live settings', () => {
    const base = {
        DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
        AI_SERVICE_TOKEN: 's'.repeat(48),
        CRON_SECRET: 'c'.repeat(48),
    };
    assert.throws(() => loadConfig({ ...base, NODE_ENV: 'production', SOCIAL_AUTH_MODE: 'mock' }), /SOCIAL_AUTH_MODE/);
    assert.throws(() => loadConfig({ ...base, NODE_ENV: 'production', EMAIL_DELIVERY_MODE: 'mock' }), /EMAIL_DELIVERY_MODE/);
    assert.throws(() => loadConfig({ ...base, SOCIAL_AUTH_MODE: 'live' }), /APPLE_CLIENT_IDS/);
});

test('App API config rejects invalid values without echoing them', () => {
    assert.throws(
        () =>
            loadConfig({
                PORT: 'not-a-port',
                DATABASE_URL: 'do-not-echo-this',
            }),
        (error) => {
            assert.match(error.message, /PORT/);
            assert.match(error.message, /DATABASE_URL/);
            assert.doesNotMatch(error.message, /do-not-echo-this/);
            return true;
        },
    );
});

test('App API config rejects non-PostgreSQL connection URLs', () => {
    assert.throws(
        () => loadConfig({ DATABASE_URL: 'https://example.invalid/database' }),
        /DATABASE_URL/,
    );
});

test('App API config rejects invalid coin reward policy values', () => {
    assert.throws(
        () =>
            loadConfig({
                DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
                QUESTION_CORRECT_REWARD_COINS: '-1',
            }),
        /QUESTION_CORRECT_REWARD_COINS/,
    );
});

test('App API keeps the AI timeout below the deployed worker function maximum', () => {
    assert.throws(
        () =>
            loadConfig({
                DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
                AI_QUESTION_API_TIMEOUT_MS: '160001',
            }),
        /AI_QUESTION_API_TIMEOUT_MS/,
    );
});

test('App API requires the shared AI service token in production', () => {
    const databaseUrl = 'postgresql://test:test@localhost:5432/test';
    assert.throws(
        () => loadConfig({ NODE_ENV: 'production', DATABASE_URL: databaseUrl }),
        /AI_SERVICE_TOKEN|CRON_SECRET/,
    );
    assert.doesNotThrow(() =>
        loadConfig({
            NODE_ENV: 'production',
            DATABASE_URL: databaseUrl,
            AI_SERVICE_TOKEN: 's'.repeat(48),
            CRON_SECRET: 'c'.repeat(48),
        }),
    );
    assert.throws(
        () =>
            loadConfig({
                NODE_ENV: 'production',
                DATABASE_URL: databaseUrl,
                AI_SERVICE_TOKEN: 's'.repeat(48),
            }),
        /CRON_SECRET/,
    );
});
