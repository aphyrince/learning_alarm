import assert from 'node:assert/strict';
import { X509Certificate } from 'node:crypto';
import { test } from 'node:test';
import { appleRootCaG3, verifyAppleSignedData } from '../dist/modules/payments/apple-jws.js';
import { createAppleStore } from '../dist/modules/payments/apple-store.js';
import { createAppleTestChain } from './helpers/x509.js';

const now = () => new Date('2026-06-01T00:00:00Z');
const bundleId = 'com.example.app';
const transaction = (overrides = {}) => ({
    transactionId: '2000000123', bundleId, productId: 'ios.coin100', purchaseDate: Date.parse('2026-05-31T12:00:00Z'),
    quantity: 1, type: 'Consumable', environment: 'Sandbox', appAccountToken: '3D7AB471-27E8-47D8-A81D-A919C8FB9289',
    price: 1990, currency: 'USD', signedDate: Date.parse('2026-05-31T12:00:01Z'), ...overrides,
});
const rejectsInvalid = (callback) =>
    assert.throws(callback, { code: 'INVALID_STORE_TRANSACTION', statusCode: 400 });

test('the pinned Apple root is the genuine Apple Root CA - G3', () => {
    const certificate = new X509Certificate(appleRootCaG3);
    assert.equal(
        certificate.fingerprint256.replaceAll(':', '').toLowerCase(),
        '63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179',
    );
    assert.match(certificate.subject, /Apple Root CA - G3/);
});

test('a JWS chained to a trusted root with Apple markers and a valid ES256 signature is accepted', () => {
    const chain = createAppleTestChain();
    const payload = transaction();
    assert.deepEqual(
        verifyAppleSignedData(chain.jws(payload), { roots: [chain.root], now }),
        payload,
    );
});

test('forged, tampered or untrusted JWS values are rejected', () => {
    const chain = createAppleTestChain();
    const other = createAppleTestChain();
    const options = { roots: [chain.root], now };
    const good = chain.jws(transaction());

    const [header, , signature] = good.split('.');
    const forgedPayload = Buffer.from(JSON.stringify(transaction({ productId: 'ios.coin1000' }))).toString('base64url');
    rejectsInvalid(() => verifyAppleSignedData(`${header}.${forgedPayload}.${signature}`, options));
    // Signed by a key that is not the certificate's leaf key.
    rejectsInvalid(() => verifyAppleSignedData(chain.jws(transaction(), { key: other.leafKey }), options));
    // Whole chain minted by someone else: signature is fine but the root is not pinned.
    rejectsInvalid(() => verifyAppleSignedData(other.jws(transaction()), options));
    // The real Apple root does not trust a test chain.
    rejectsInvalid(() => verifyAppleSignedData(good, { now }));
    rejectsInvalid(() => verifyAppleSignedData(chain.jws(transaction(), { header: { alg: 'none' } }), options));
    rejectsInvalid(() => verifyAppleSignedData(chain.jws(transaction(), { chain: chain.x5c.slice(0, 2) }), options));
    rejectsInvalid(() => verifyAppleSignedData('not.a.jws', options));
    rejectsInvalid(() => verifyAppleSignedData('only-one-part', options));
});

test('certificates without Apple markers or outside their validity window are rejected', () => {
    const unmarked = createAppleTestChain({ leafMarker: false });
    rejectsInvalid(() => verifyAppleSignedData(unmarked.jws(transaction()), { roots: [unmarked.root], now }));
    const noIntermediateMarker = createAppleTestChain({ intermediateMarker: false });
    rejectsInvalid(() => verifyAppleSignedData(noIntermediateMarker.jws(transaction()), { roots: [noIntermediateMarker.root], now }));
    const expired = createAppleTestChain({ notAfter: new Date('2026-01-01T00:00:00Z') });
    rejectsInvalid(() => verifyAppleSignedData(expired.jws(transaction()), { roots: [expired.root], now }));
    const chain = createAppleTestChain();
    rejectsInvalid(() => verifyAppleSignedData(
        chain.jws(transaction({ signedDate: Date.parse('2030-01-01T00:00:00Z') })), { roots: [chain.root], now },
    ));
});

test('Apple transactions are mapped and checked against bundle, product and environment', async () => {
    const chain = createAppleTestChain();
    const { verifier } = createAppleStore({ bundleId, roots: [chain.root], now });
    const verify = (overrides, productId = 'ios.coin100') =>
        verifier.verify({ productId, transaction: chain.jws(transaction(overrides)) });

    const purchase = await verify({});
    assert.deepEqual(
        { ...purchase, purchasedAt: purchase.purchasedAt.toISOString() },
        {
            store: 'APP_STORE', environment: 'SANDBOX', transactionId: '2000000123', storeProductId: 'ios.coin100',
            purchasedAt: '2026-05-31T12:00:00.000Z', quantity: 1, state: 'purchased',
            accountRef: '3d7ab471-27e8-47d8-a81d-a919c8fb9289', priceMinor: 199, currency: 'USD',
        },
    );
    assert.equal((await verify({ environment: 'Production' })).environment, 'PRODUCTION');
    assert.equal((await verify({ revocationDate: Date.parse('2026-05-31T13:00:00Z') })).state, 'revoked');
    assert.equal((await verify({ appAccountToken: undefined })).accountRef, null);
    await assert.rejects(verify({ bundleId: 'com.other.app' }), { code: 'INVALID_STORE_TRANSACTION' });
    await assert.rejects(verify({}, 'ios.coin500'), { code: 'INVALID_STORE_TRANSACTION' });
    await assert.rejects(verify({ environment: 'Xcode' }), { code: 'INVALID_STORE_TRANSACTION' });
    await assert.rejects(verify({ environment: 'LocalTesting' }), { code: 'INVALID_STORE_TRANSACTION' });
    await assert.rejects(verify({ type: 'Auto-Renewable Subscription' }), { code: 'INVALID_STORE_TRANSACTION' });
    await assert.rejects(
        verifier.verify({ productId: 'ios.coin100', transaction: createAppleTestChain().jws(transaction()) }),
        { code: 'INVALID_STORE_TRANSACTION' },
    );
});

test('App Store Server Notifications V2 map refunds, revocations and reversals', () => {
    const chain = createAppleTestChain();
    const { decodeNotification } = createAppleStore({ bundleId, appAppleId: '123456', roots: [chain.root], now });
    const notification = (notificationType, data = {}) =>
        chain.jws({
            notificationType, notificationUUID: `uuid-${notificationType}`,
            signedDate: Date.parse('2026-05-31T14:00:00Z'),
            data: {
                environment: 'Sandbox', bundleId, appAppleId: 123456,
                signedTransactionInfo: chain.jws(transaction()), ...data,
            },
        });

    const refund = decodeNotification(notification('REFUND'));
    assert.equal(refund.kind, 'refund');
    assert.equal(refund.id, 'uuid-REFUND');
    assert.equal(refund.transactionId, '2000000123');
    assert.equal(refund.storeProductId, 'ios.coin100');
    assert.equal(refund.environment, 'SANDBOX');
    assert.equal(decodeNotification(notification('REVOKE')).kind, 'refund');
    assert.equal(decodeNotification(notification('REFUND_REVERSED')).kind, 'refund_reversed');
    assert.equal(decodeNotification(notification('DID_RENEW')).kind, 'ignored');
    assert.equal(decodeNotification(chain.jws({
        notificationType: 'TEST', notificationUUID: 'test-uuid', signedDate: Date.parse('2026-05-31T14:00:00Z'),
    })).kind, 'ignored');
    assert.equal(decodeNotification(notification('REFUND', { bundleId: 'com.other.app' })).kind, 'ignored');
    assert.equal(decodeNotification(notification('REFUND', { appAppleId: 999 })).kind, 'ignored');
    rejectsInvalid(() => decodeNotification(createAppleTestChain().jws({ notificationType: 'REFUND' })));
    rejectsInvalid(() => decodeNotification(notification('REFUND', { signedTransactionInfo: 'garbage' })));
});
