import assert from 'node:assert/strict';
import { test } from 'node:test';
import { enabledSocialProviders, loadConfig } from '../dist/config/env.js';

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
            STORE_PURCHASE_MODE: 'disabled',
            MOCK_COIN_PURCHASES: 'disabled',
            LOCAL_QUESTION_WORKER: 'disabled',
        },
    );
});

test('mock coin purchases require local development or a production user allowlist', () => {
    const config = { DATABASE_URL: 'postgresql://test:test@localhost:5432/test', MOCK_COIN_PURCHASES: 'enabled' };
    assert.doesNotThrow(() => loadConfig(config));
    assert.throws(() => loadConfig({ ...config, NODE_ENV: 'test' }), /MOCK_COIN_PURCHASES/);
    assert.throws(() => loadConfig({ ...config, DATABASE_URL: 'postgresql://test:test@remote.example/test' }), /MOCK_COIN_PURCHASES/);

    const production = {
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://test:test@db.example/test',
        AI_SERVICE_TOKEN: 's'.repeat(32),
        CRON_SECRET: 'c'.repeat(32),
        MOCK_COIN_PURCHASES: 'enabled',
    };
    assert.throws(() => loadConfig(production), /MOCK_COIN_PURCHASES/);
    assert.throws(
        () => loadConfig({ ...production, MOCK_COIN_PURCHASE_USER_IDS: 'not-a-uuid' }),
        /MOCK_COIN_PURCHASE_USER_IDS/,
    );
    assert.throws(
        () => loadConfig({ ...production, MOCK_COIN_PURCHASE_USER_IDS: ' ' }),
        /MOCK_COIN_PURCHASE_USER_IDS/,
    );
    assert.throws(
        () => loadConfig({
            ...production,
            MOCK_COIN_PURCHASES: 'disabled',
            MOCK_COIN_PURCHASE_USER_IDS: '00000000-0000-4000-8000-000000000001',
        }),
        /MOCK_COIN_PURCHASE_USER_IDS/,
    );
    assert.doesNotThrow(() =>
        loadConfig({
            ...production,
            MOCK_COIN_PURCHASE_USER_IDS: '00000000-0000-4000-8000-000000000001',
        }),
    );
    assert.throws(
        () =>
            loadConfig({
                ...production,
                MOCK_COIN_PURCHASE_USER_IDS: '00000000-0000-4000-8000-000000000001',
                STORE_PURCHASE_MODE: 'live',
                APPLE_IAP_BUNDLE_ID: 'com.example.app',
            }),
        /MOCK_COIN_PURCHASES/,
    );
});

test('local question worker requires a local development database and service token', () => {
    const config = { DATABASE_URL: 'postgresql://test:test@localhost:5432/test', LOCAL_QUESTION_WORKER: 'enabled' };
    assert.throws(() => loadConfig(config), /LOCAL_QUESTION_WORKER/);
    const valid = { ...config, AI_SERVICE_TOKEN: 'a'.repeat(32) };
    assert.doesNotThrow(() => loadConfig(valid));
    assert.throws(() => loadConfig({ ...valid, NODE_ENV: 'test' }), /LOCAL_QUESTION_WORKER/);
    assert.throws(() => loadConfig({ ...valid, DATABASE_URL: 'postgresql://test:test@remote.example/test' }), /LOCAL_QUESTION_WORKER/);
});

test('store purchases require a store configuration and forbid sandbox in production', () => {
    const base = { DATABASE_URL: 'postgresql://test:test@localhost:5432/test', STORE_PURCHASE_MODE: 'sandbox' };
    const production = { NODE_ENV: 'production', AI_SERVICE_TOKEN: 's'.repeat(48), CRON_SECRET: 'c'.repeat(48) };
    const serviceAccount = JSON.stringify({ client_email: 'play@p.iam.gserviceaccount.com', private_key: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n' });
    const google = { GOOGLE_PLAY_PACKAGE_NAME: 'com.example.app', GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: serviceAccount };

    assert.throws(() => loadConfig(base), /APPLE_IAP_BUNDLE_ID/);
    assert.doesNotThrow(() => loadConfig({ ...base, APPLE_IAP_BUNDLE_ID: 'com.example.app' }));
    assert.doesNotThrow(() => loadConfig({ ...base, ...google }));
    assert.throws(() => loadConfig({ ...base, GOOGLE_PLAY_PACKAGE_NAME: 'com.example.app' }), /GOOGLE_PLAY_SERVICE_ACCOUNT_JSON/);
    assert.throws(() => loadConfig({ ...base, GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: serviceAccount }), /GOOGLE_PLAY_PACKAGE_NAME/);
    assert.throws(() => loadConfig({ ...base, ...google, GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: '{"client_email":"x"}' }), /GOOGLE_PLAY_SERVICE_ACCOUNT_JSON/);
    assert.throws(() => loadConfig({ ...base, APPLE_IAP_BUNDLE_ID: 'com.example.app', APPLE_IAP_APP_ID: 'abc' }), /APPLE_IAP_APP_ID/);

    // Sandbox purchases never run in production; live does, with either store.
    assert.throws(() => loadConfig({ ...base, ...production, APPLE_IAP_BUNDLE_ID: 'com.example.app' }), /STORE_PURCHASE_MODE/);
    assert.doesNotThrow(() => loadConfig({
        ...base, ...production, STORE_PURCHASE_MODE: 'live', APPLE_IAP_BUNDLE_ID: 'com.example.app',
    }));
    assert.throws(() => loadConfig({ ...base, ...production, STORE_PURCHASE_MODE: 'live' }), /APPLE_IAP_BUNDLE_ID/);

    // Real-time notifications need both settings and the Google purchase settings.
    const rtdn = { GOOGLE_PLAY_RTDN_AUDIENCE: 'https://api.example.test/v1/store-notifications/google', GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT: 'push@p.iam.gserviceaccount.com' };
    assert.doesNotThrow(() => loadConfig({ ...base, ...google, ...rtdn }));
    assert.throws(() => loadConfig({ ...base, ...google, GOOGLE_PLAY_RTDN_AUDIENCE: rtdn.GOOGLE_PLAY_RTDN_AUDIENCE }), /GOOGLE_PLAY_RTDN_AUDIENCE/);
    assert.throws(() => loadConfig({ ...base, APPLE_IAP_BUNDLE_ID: 'com.example.app', ...rtdn }), /GOOGLE_PLAY_RTDN_AUDIENCE/);
});

test('store credentials are never echoed in configuration errors', () => {
    assert.throws(
        () => loadConfig({
            DATABASE_URL: 'postgresql://test:test@localhost:5432/test', STORE_PURCHASE_MODE: 'live',
            GOOGLE_PLAY_PACKAGE_NAME: 'com.example.app', GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: '{"private_key":"super-secret-key"}',
        }),
        (error) => {
            assert.match(error.message, /GOOGLE_PLAY_SERVICE_ACCOUNT_JSON/);
            assert.doesNotMatch(error.message, /super-secret-key/);
            return true;
        },
    );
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

test('Resend email delivery needs an API key and sender', () => {
    const base = { DATABASE_URL: 'postgresql://test:test@localhost:5432/test' };
    assert.throws(() => loadConfig({ ...base, EMAIL_DELIVERY_MODE: 'resend' }), /EMAIL_PROVIDER_API_KEY|EMAIL_FROM/);
    assert.throws(
        () => loadConfig({ ...base, EMAIL_DELIVERY_MODE: 'resend', EMAIL_PROVIDER_API_KEY: 'k' }),
        /EMAIL_FROM/,
    );
    assert.doesNotThrow(() => loadConfig({
        ...base, EMAIL_DELIVERY_MODE: 'resend', EMAIL_PROVIDER_API_KEY: 'k', EMAIL_FROM: 'noreply@example.com',
    }));
});

test('live social authentication can be limited to the providers that have credentials', () => {
    const base = { DATABASE_URL: 'postgresql://test:test@localhost:5432/test', SOCIAL_AUTH_MODE: 'live' };
    assert.throws(() => loadConfig({ ...base, SOCIAL_AUTH_PROVIDERS: 'google' }), /GOOGLE_CLIENT_IDS/);
    const config = loadConfig({
        ...base, SOCIAL_AUTH_PROVIDERS: 'google', GOOGLE_CLIENT_IDS: 'id.apps.googleusercontent.com',
    });
    assert.deepEqual(enabledSocialProviders(config.SOCIAL_AUTH_PROVIDERS), {
        apple: false, google: true, naver: false,
    });
    assert.throws(() => loadConfig({ ...base, SOCIAL_AUTH_PROVIDERS: 'kakao' }), /SOCIAL_AUTH_PROVIDERS/);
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
