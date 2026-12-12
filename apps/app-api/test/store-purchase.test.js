import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { buildApp } from '../dist/application.js';
import { HttpError } from '../dist/lib/http-error.js';
import { createStorePurchaseService } from '../dist/modules/payments/store-service.js';

const userId = randomUUID();
const requestId = randomUUID();
const purchase = (overrides = {}) => ({
    store: 'APP_STORE', environment: 'SANDBOX', transactionId: 'tx-1', storeProductId: 'ios.coin100',
    purchasedAt: new Date('2026-05-31T12:00:00Z'), quantity: 1, state: 'purchased', accountRef: userId,
    priceMinor: 199, currency: 'USD', ...overrides,
});
const credited = (status = 'credited') => ({
    status, balance: 100,
    transaction: { id: randomUUID(), userId, amount: 100, type: 'charge', description: 'Store purchase', createdAt: new Date() },
    payment: { id: randomUUID(), userId, productId: 'coin_100', amount: 199, status: 'succeeded', transactionId: 'tx-1', createdAt: new Date() },
});

function setup({ mode = 'sandbox', verified = purchase(), creditResult = credited(), finalize, notifications = {} } = {}) {
    const state = { credits: [], received: [], finalized: [] };
    const verifier = (platform) => ({
        store: platform === 'ios' ? 'APP_STORE' : 'PLAY_STORE',
        async verify(input) {
            if (input.transaction === 'forged') throw new HttpError(400, 'INVALID_STORE_TRANSACTION', 'Store transaction could not be verified.');
            return verified;
        },
        ...(finalize === undefined ? {} : {
            async finalize(input) { state.finalized.push(input); if (finalize === 'fail') throw new Error('store down'); },
        }),
    });
    const repository = {
        async creditPurchase(user, value) { state.credits.push({ user, value }); return creditResult; },
        async receiveNotification(value) { state.received.push(value); },
    };
    const service = createStorePurchaseService({
        repository, mode, verifiers: { ios: verifier('ios'), android: verifier('android') },
        decoders: {
            apple: { decodeNotification: () => notifications.apple },
            google: { decodeNotification: () => notifications.google },
        },
    });
    const app = buildApp({
        logger: false,
        authService: { async authenticate(token) { if (token !== 'valid') throw new HttpError(401, 'INVALID_SESSION', 'x'); return { userId, role: 'user' }; } },
        userService: { async getById() {}, async deleteAccount() {} },
        storePurchase: { service, notifications: { apple: true, googlePush: async (header) => { if (header !== 'Bearer push') throw new HttpError(401, 'INVALID_NOTIFICATION_AUTH', 'x'); } } },
    });
    const post = (payload, token = 'valid') => app.inject({
        method: 'POST', url: '/v1/payments/store', headers: token ? { authorization: `Bearer ${token}` } : {},
        payload: { requestId, platform: 'ios', productId: 'ios.coin100', transaction: 'signed-jws', ...payload },
    });
    return { app, post, state };
}

test('a verified purchase credits once and reports replays and server-side finalization', async (t) => {
    const { app, post, state } = setup({ finalize: 'ok' });
    t.after(() => app.close());
    const first = await post({});
    assert.equal(first.statusCode, 200);
    const body = first.json();
    assert.equal(body.balance, 100);
    assert.equal(body.replayed, false);
    assert.equal(body.finalized, true);
    assert.equal(body.requestId, requestId);
    assert.equal(state.credits.length, 1);
    assert.equal(state.credits[0].user, userId);
    assert.equal(state.credits[0].value.transactionId, 'tx-1');
    assert.deepEqual(state.finalized, [{ productId: 'ios.coin100', transaction: 'signed-jws' }]);

    const replay = setup({ creditResult: credited('replayed') });
    t.after(() => replay.app.close());
    assert.equal((await replay.post({})).json().replayed, true);
});

test('finalization failures never undo a credit', async (t) => {
    const { app, post } = setup({ finalize: 'fail' });
    t.after(() => app.close());
    const response = await post({});
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().finalized, false);
});

test('sandbox mode rejects production purchases and live mode rejects sandbox ones', async (t) => {
    const sandbox = setup({ mode: 'sandbox', verified: purchase({ environment: 'PRODUCTION' }) });
    const live = setup({ mode: 'live', verified: purchase({ environment: 'SANDBOX' }) });
    const liveOk = setup({ mode: 'live', verified: purchase({ environment: 'PRODUCTION' }) });
    t.after(() => Promise.all([sandbox.app.close(), live.app.close(), liveOk.app.close()]));
    for (const { post, state } of [sandbox, live]) {
        const response = await post({});
        assert.equal(response.statusCode, 409);
        assert.equal(response.json().error.code, 'STORE_ENVIRONMENT_MISMATCH');
        assert.equal(state.credits.length, 0);
    }
    assert.equal((await liveOk.post({})).statusCode, 200);
});

test('product, account, quantity and state mismatches are refused before crediting', async (t) => {
    const cases = [
        [purchase({ storeProductId: 'ios.coin1000' }), 400, 'INVALID_STORE_TRANSACTION'],
        [purchase({ accountRef: randomUUID() }), 403, 'STORE_ACCOUNT_MISMATCH'],
        [purchase({ accountRef: null }), 403, 'STORE_ACCOUNT_MISMATCH'],
        [purchase({ quantity: 2 }), 400, 'INVALID_STORE_TRANSACTION'],
        [purchase({ state: 'pending' }), 409, 'PURCHASE_PENDING'],
        [purchase({ state: 'canceled' }), 409, 'PURCHASE_NOT_VALID'],
        [purchase({ state: 'revoked' }), 409, 'PURCHASE_NOT_VALID'],
    ];
    for (const [verified, status, code] of cases) {
        const { app, post, state } = setup({ verified });
        t.after(() => app.close());
        const response = await post({});
        assert.equal(response.statusCode, status, code);
        assert.equal(response.json().error.code, code);
        assert.equal(state.credits.length, 0);
    }
});

test('repository outcomes become conflicts, missing products and balance limits', async (t) => {
    const cases = [
        ['conflict', 409, 'STORE_TRANSACTION_CONFLICT'],
        ['refunded', 409, 'PURCHASE_NOT_VALID'],
        ['unknown_product', 404, 'STORE_PRODUCT_UNKNOWN'],
        ['account_not_found', 404, 'COIN_ACCOUNT_NOT_FOUND'],
        ['balance_limit', 409, 'COIN_BALANCE_LIMIT'],
    ];
    for (const [result, status, code] of cases) {
        const { app, post } = setup({ creditResult: { status: result } });
        t.after(() => app.close());
        const response = await post({});
        assert.equal(response.statusCode, status);
        assert.equal(response.json().error.code, code);
    }
});

test('forged transactions, bad bodies and anonymous callers never reach the ledger', async (t) => {
    const { app, post, state } = setup();
    t.after(() => app.close());
    assert.equal((await post({ transaction: 'forged' })).statusCode, 400);
    assert.equal((await post({ requestId: 'not-a-uuid' })).statusCode, 400);
    assert.equal((await post({ platform: 'web' })).statusCode, 400);
    assert.equal((await post({ extra: true })).statusCode, 400);
    assert.equal((await post({}, null)).statusCode, 401);
    assert.equal((await post({}, 'invalid')).statusCode, 401);
    assert.equal(state.credits.length, 0);

    const noAndroid = createStorePurchaseService({
        repository: { async creditPurchase() { throw new Error('unreachable'); }, async receiveNotification() {} },
        verifiers: {}, mode: 'sandbox',
    });
    await assert.rejects(
        noAndroid.purchase(userId, { requestId, platform: 'android', productId: 'x', transaction: 'y' }),
        { code: 'STORE_NOT_ENABLED' },
    );
});

test('notifications are authenticated, environment-checked and recorded', async (t) => {
    const refund = { id: 'n-1', type: 'REFUND', kind: 'refund', store: 'APP_STORE', environment: 'SANDBOX', transactionId: 'tx-1', storeProductId: 'ios.coin100', eventAt: new Date() };
    const apple = setup({ notifications: { apple: refund } });
    t.after(() => apple.app.close());
    const send = (app, url, payload, headers = {}) => app.inject({ method: 'POST', url, payload, headers });
    assert.equal((await send(apple.app, '/v1/store-notifications/apple', { signedPayload: 'jws' })).statusCode, 200);
    assert.deepEqual(apple.state.received, [refund]);
    assert.equal((await send(apple.app, '/v1/store-notifications/apple', {})).statusCode, 400);

    const mismatch = setup({ mode: 'live', notifications: { apple: refund } });
    t.after(() => mismatch.app.close());
    await send(mismatch.app, '/v1/store-notifications/apple', { signedPayload: 'jws' });
    assert.equal(mismatch.state.received[0].kind, 'ignored');
    assert.equal(mismatch.state.received[0].reason, 'environment_mismatch');

    const googleRefund = { id: 'google:m', type: 'VOIDED_PURCHASE', kind: 'refund', store: 'PLAY_STORE', environment: null, transactionId: 'GPA.1', storeProductId: null, eventAt: new Date() };
    const google = setup({ notifications: { google: googleRefund } });
    t.after(() => google.app.close());
    assert.equal((await send(google.app, '/v1/store-notifications/google', { message: {} })).statusCode, 401);
    assert.equal((await send(google.app, '/v1/store-notifications/google', { message: {} }, { authorization: 'Bearer push' })).statusCode, 200);
    assert.equal(google.state.received[0].environment, 'SANDBOX');
    assert.equal(google.state.received[0].kind, 'refund');

    const bare = buildApp({
        logger: false,
        storePurchase: {
            service: createStorePurchaseService({ repository: {}, verifiers: {}, mode: 'sandbox' }),
            notifications: { apple: false },
        },
    });
    t.after(() => bare.close());
    assert.equal((await send(bare, '/v1/store-notifications/apple', { signedPayload: 'jws' })).statusCode, 404);
    assert.equal((await send(bare, '/v1/store-notifications/google', {})).statusCode, 404);
});
