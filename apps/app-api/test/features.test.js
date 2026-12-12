import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../dist/application.js';
import { buildFeatureConfig } from '../dist/modules/config/features.js';

const off = {
    socialAuthMode: 'disabled',
    socialProviders: { apple: true, google: true, naver: true },
    emailDeliveryEnabled: false,
    storeMode: 'disabled',
    stores: { ios: false, android: false },
    mockCoinPurchases: false,
};

test('feature config is fully off by default and never exposes secrets', () => {
    const config = buildFeatureConfig({ ...off, naverClientId: 'naver-id' });
    assert.deepEqual(config.socialAuth, {
        mode: 'disabled', providers: { apple: false, google: false, naver: false }, naverClientId: null,
    });
    assert.equal(config.emailVerification.enabled, false);
    assert.deepEqual(config.purchases, { mode: 'disabled', stores: { ios: false, android: false } });
});

test('feature config reflects social providers, email delivery and purchase mode', () => {
    const live = buildFeatureConfig({
        ...off, socialAuthMode: 'live', socialProviders: { apple: false, google: true, naver: true },
        naverClientId: 'naver-id', emailDeliveryEnabled: true, storeMode: 'live',
        stores: { ios: true, android: false }, mockCoinPurchases: true,
    });
    assert.deepEqual(live.socialAuth.providers, { apple: false, google: true, naver: true });
    assert.equal(live.socialAuth.naverClientId, 'naver-id');
    assert.equal(live.emailVerification.enabled, true);
    assert.equal(live.emailVerification.codeLength, 6);
    assert.deepEqual(live.purchases, { mode: 'live', stores: { ios: true, android: false } });
    const sandbox = buildFeatureConfig({ ...off, storeMode: 'sandbox', stores: { ios: true, android: true } });
    assert.equal(sandbox.purchases.mode, 'sandbox');
    const mock = buildFeatureConfig({ ...off, socialAuthMode: 'mock', mockCoinPurchases: true, stores: { ios: true, android: true } });
    assert.equal(mock.socialAuth.mode, 'mock');
    assert.equal(mock.socialAuth.naverClientId, null);
    assert.deepEqual(mock.purchases, { mode: 'mock', stores: { ios: false, android: false } });
});

test('GET /v1/features is public and not cacheable', async (t) => {
    const app = buildApp({ logger: false, featureConfig: buildFeatureConfig(off) });
    t.after(() => app.close());
    const response = await app.inject({ method: 'GET', url: '/v1/features' });
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers['cache-control'], 'no-store');
    assert.equal(response.json().purchases.mode, 'disabled');
});
