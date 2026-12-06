import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { test } from 'node:test';
import { SignJWT } from 'jose';
import { createGooglePushVerifier } from '../dist/modules/payments/google-push-auth.js';
import { createGoogleStore, parseServiceAccount } from '../dist/modules/payments/google-store.js';

const { privateKey: pem } = generateKeyPairSync('rsa', {
    modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const serviceAccount = { client_email: 'play@project.iam.gserviceaccount.com', private_key: pem };
const packageName = 'com.example.app';
const now = () => new Date('2026-06-01T00:00:00Z');
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function fakeGoogle(handler) {
    const calls = [];
    const fetcher = async (url, init = {}) => {
        const target = String(url);
        calls.push({ url: target, method: init.method, headers: init.headers, body: init.body });
        if (target === 'https://oauth2.googleapis.com/token') return json({ access_token: 'access-1', expires_in: 3600 });
        return handler(target, init);
    };
    return { fetcher, calls };
}
const product = (overrides = {}) => ({
    kind: 'androidpublisher#productPurchase', purchaseTimeMillis: '1780228800000', purchaseState: 0, consumptionState: 0,
    orderId: 'GPA.3333-4444-5555-66666', quantity: 1, obfuscatedExternalAccountId: '3D7AB471-27E8-47D8-A81D-A919C8FB9289',
    ...overrides,
});

test('service account JSON must contain an email and private key', () => {
    assert.equal(parseServiceAccount(JSON.stringify(serviceAccount)).client_email, serviceAccount.client_email);
    assert.throws(() => parseServiceAccount('{"client_email":"x@y"}'));
    assert.throws(() => parseServiceAccount('not json'));
});

test('Google purchases are verified through the Play Developer API with a cached service-account token', async () => {
    const { fetcher, calls } = fakeGoogle(() => json(product()));
    const { verifier } = createGoogleStore({ packageName, serviceAccount, fetch: fetcher, now });
    const purchase = await verifier.verify({ productId: 'android.coin100', transaction: 'token/with+chars' });
    assert.deepEqual(
        { ...purchase, purchasedAt: purchase.purchasedAt.toISOString() },
        {
            store: 'PLAY_STORE', environment: 'PRODUCTION', transactionId: 'GPA.3333-4444-5555-66666',
            storeProductId: 'android.coin100', purchasedAt: '2026-05-31T12:00:00.000Z', quantity: 1, state: 'purchased',
            accountRef: '3d7ab471-27e8-47d8-a81d-a919c8fb9289', priceMinor: null, currency: null,
        },
    );
    await verifier.verify({ productId: 'android.coin100', transaction: 'another-token' });
    const tokenCalls = calls.filter((call) => call.url.endsWith('/token'));
    assert.equal(tokenCalls.length, 1);
    const assertion = new URLSearchParams(tokenCalls[0].body).get('assertion');
    const claims = JSON.parse(Buffer.from(assertion.split('.')[1], 'base64url').toString());
    assert.equal(claims.iss, serviceAccount.client_email);
    assert.equal(claims.scope, 'https://www.googleapis.com/auth/androidpublisher');
    const get = calls.find((call) => call.url.includes('/purchases/products/'));
    assert.equal(
        get.url,
        `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${packageName}/purchases/products/android.coin100/tokens/token%2Fwith%2Bchars`,
    );
    assert.equal(get.headers.authorization, 'Bearer access-1');
});

test('Google purchase states, test purchases and unsupported purchase types are classified', async () => {
    let body = product();
    const { fetcher } = fakeGoogle(() => json(body));
    const { verifier } = createGoogleStore({ packageName, serviceAccount, fetch: fetcher, now });
    const verify = async (overrides) => {
        body = product(overrides);
        return verifier.verify({ productId: 'android.coin100', transaction: 'token' });
    };
    assert.equal((await verify({ purchaseState: 2 })).state, 'pending');
    assert.equal((await verify({ purchaseState: 1 })).state, 'canceled');
    assert.equal((await verify({ purchaseType: 0 })).environment, 'SANDBOX');
    assert.equal((await verify({ consumptionState: 1 })).state, 'purchased');
    await assert.rejects(verify({ purchaseType: 1 }), { code: 'INVALID_STORE_TRANSACTION' });
    await assert.rejects(verify({ purchaseType: 2 }), { code: 'INVALID_STORE_TRANSACTION' });
    await assert.rejects(verify({ orderId: undefined }), { code: 'INVALID_STORE_TRANSACTION' });
    await assert.rejects(verify({ purchaseTimeMillis: 'soon' }), { code: 'INVALID_STORE_TRANSACTION' });
});

test('Google API failures map to invalid transactions or an unavailable store', async () => {
    let status = 404;
    const { fetcher } = fakeGoogle(() => json({}, status));
    const { verifier } = createGoogleStore({ packageName, serviceAccount, fetch: fetcher, now });
    const verify = () => verifier.verify({ productId: 'android.coin100', transaction: 'token' });
    await assert.rejects(verify(), { code: 'INVALID_STORE_TRANSACTION', statusCode: 400 });
    status = 410;
    await assert.rejects(verify(), { code: 'INVALID_STORE_TRANSACTION' });
    for (status of [401, 403, 429, 500]) {
        await assert.rejects(verify(), { code: 'STORE_PROVIDER_UNAVAILABLE', statusCode: 503 });
    }
    const broken = createGoogleStore({
        packageName, serviceAccount, now,
        fetch: async () => { throw new Error('network'); },
    });
    await assert.rejects(
        broken.verifier.verify({ productId: 'android.coin100', transaction: 'token' }),
        { code: 'STORE_PROVIDER_UNAVAILABLE' },
    );
    const noToken = createGoogleStore({ packageName, serviceAccount, now, fetch: async () => json({}, 401) });
    await assert.rejects(
        noToken.verifier.verify({ productId: 'android.coin100', transaction: 'token' }),
        { code: 'STORE_PROVIDER_UNAVAILABLE' },
    );
});

test('finalizing consumes the purchase and tolerates an already consumed one', async () => {
    let status = 200;
    const { fetcher, calls } = fakeGoogle(() => json({}, status));
    const { verifier } = createGoogleStore({ packageName, serviceAccount, fetch: fetcher, now });
    await verifier.finalize({ productId: 'android.coin100', transaction: 'token' });
    const consume = calls.find((call) => call.url.endsWith(':consume'));
    assert.equal(consume.method, 'POST');
    status = 400;
    await verifier.finalize({ productId: 'android.coin100', transaction: 'token' });
    status = 500;
    await assert.rejects(verifier.finalize({ productId: 'android.coin100', transaction: 'token' }), { code: 'STORE_PROVIDER_UNAVAILABLE' });
});

test('real-time developer notifications map voided one-time purchases to refunds', () => {
    const { decodeNotification } = createGoogleStore({ packageName, serviceAccount, now, fetch: async () => json({}) });
    const push = (data, messageId = 'm-1') => ({
        message: { data: Buffer.from(JSON.stringify(data)).toString('base64'), messageId }, subscription: 'projects/p/subscriptions/s',
    });
    const voided = (overrides = {}) => ({
        version: '1.0', packageName, eventTimeMillis: '1780232400000',
        voidedPurchaseNotification: { purchaseToken: 'token', orderId: 'GPA.1', productType: 2, refundType: 1, ...overrides },
    });
    const refund = decodeNotification(push(voided()));
    assert.equal(refund.kind, 'refund');
    assert.equal(refund.id, 'google:m-1');
    assert.equal(refund.transactionId, 'GPA.1');
    assert.equal(refund.type, 'VOIDED_PURCHASE');
    assert.equal(refund.environment, null);
    assert.equal(decodeNotification(push(voided({ refundType: 2 }))).kind, 'review');
    assert.equal(decodeNotification(push(voided({ productType: 1 }))).kind, 'ignored');
    assert.equal(decodeNotification(push({ ...voided(), packageName: 'com.other' })).kind, 'ignored');
    assert.equal(decodeNotification(push({ version: '1.0', packageName, testNotification: { version: '1.0' } })).kind, 'ignored');
    assert.equal(decodeNotification(push({ version: '1.0', packageName, oneTimeProductNotification: { sku: 'x' } })).kind, 'ignored');
    assert.throws(() => decodeNotification({ message: { data: 'bm90LWpzb24=', messageId: 'm' } }), { code: 'INVALID_STORE_TRANSACTION' });
    assert.throws(() => decodeNotification({ nope: true }), { code: 'INVALID_STORE_TRANSACTION' });
});

test('Pub/Sub push tokens must be Google-signed for the expected audience and service account', async () => {
    const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const getKey = async () => pair.publicKey;
    const verifyPush = createGooglePushVerifier({
        audience: 'https://api.example.test/v1/store-notifications/google',
        serviceAccount: 'push@project.iam.gserviceaccount.com', getKey,
    });
    const sign = (claims = {}, options = {}) =>
        new SignJWT({ email: 'push@project.iam.gserviceaccount.com', email_verified: true, ...claims })
            .setProtectedHeader({ alg: 'RS256' })
            .setIssuer(options.issuer ?? 'https://accounts.google.com')
            .setAudience(options.audience ?? 'https://api.example.test/v1/store-notifications/google')
            .setSubject('123').setExpirationTime('5m').sign(options.key ?? pair.privateKey);

    await verifyPush(`Bearer ${await sign()}`);
    const denied = { code: 'INVALID_NOTIFICATION_AUTH', statusCode: 401 };
    await assert.rejects(verifyPush(undefined), denied);
    await assert.rejects(verifyPush('Bearer garbage'), denied);
    await assert.rejects(verifyPush(`Bearer ${await sign({}, { audience: 'https://other.example' })}`), denied);
    await assert.rejects(verifyPush(`Bearer ${await sign({ email: 'attacker@example.com' })}`), denied);
    await assert.rejects(verifyPush(`Bearer ${await sign({ email_verified: false })}`), denied);
    await assert.rejects(verifyPush(`Bearer ${await sign({}, { issuer: 'https://evil.example' })}`), denied);
    await assert.rejects(verifyPush(`Bearer ${await sign({}, { key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey })}`), denied);
});
