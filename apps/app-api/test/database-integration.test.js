import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { createStoreRepository } from '../dist/modules/payments/store-repository.js';
import { createStorePurchaseService } from '../dist/modules/payments/store-service.js';
import { createProductRepository, createProductService } from '../dist/modules/payments/products.js';
import { createRefundAdminRepository, createRefundAdminService } from '../dist/modules/payments/refund-admin.js';
import { createProductAdminRepository, createProductAdminService } from '../dist/modules/payments/product-admin.js';
import { createAuthRepository } from '../dist/modules/auth/repository.js';
import { createAuthService } from '../dist/modules/auth/service.js';
import { createSocialRepository } from '../dist/modules/auth/social-repository.js';
import { hashPassword } from '../dist/lib/password.js';

const userId = '3d7ab471-27e8-47d8-a81d-a919c8fb9289';
const migrations = [
    '0000_faithful_blizzard', '0001_great_proudstar', '0002_strong_victor_mancha', '0003_sad_fat_cobra',
    '0004_nosy_titania', '0005_eminent_marten_broadcloak', '0006_odd_madame_web', '0007_jazzy_jean_grey',
    '0008_dear_bloodaxe', '0009_held_preparations', '0010_store_payments', '0011_pending_signups',
    '0012_user_messages', '0013_push_tokens',
];
const verified = (overrides = {}) => ({
    store: 'APP_STORE', environment: 'SANDBOX', transactionId: 'transaction-1', storeProductId: 'ios.coin100',
    purchasedAt: new Date(1760000000000), quantity: 1, state: 'purchased', accountRef: userId,
    priceMinor: 199, currency: 'USD', ...overrides,
});

async function migrate(client, names) {
    for (const migration of names) {
        await client.exec(await readFile(new URL(`../drizzle/${migration}.sql`, import.meta.url), 'utf8'));
    }
}

async function seed(client) {
    await client.query('insert into users (id, name, normalized_name) values ($1, $2, $3)', [userId, 'Test', 'test']);
    await client.query('insert into coin_accounts (user_id) values ($1)', [userId]);
    await client.exec(`
        insert into coin_products (product_code) values ('coin_100');
        insert into coin_product_versions
            (product_id, name, description, coin_amount, apple_product_id, is_active, valid_from)
        select id, '100 coins', 'Test', 100, 'ios.coin100', true, '2020-01-01' from coin_products;
    `);
}

async function setup(t) {
    const client = new PGlite();
    t.after(() => client.close());
    await migrate(client, migrations);
    await seed(client);
    const db = drizzle(client);
    const repository = createStoreRepository(db);
    // The fake store "verifies" a JSON transaction, so tests control exactly what the store reports.
    const verifier = {
        store: 'APP_STORE',
        async verify({ transaction }) {
            const value = JSON.parse(transaction);
            return { ...value, purchasedAt: new Date(value.purchasedAt) };
        },
    };
    const service = createStorePurchaseService({ repository, verifiers: { ios: verifier }, mode: 'sandbox' });
    const buy = (overrides = {}, user = userId) => service.purchase(user, {
        requestId: randomUUID(), platform: 'ios', productId: overrides.storeProductId ?? 'ios.coin100',
        transaction: JSON.stringify(verified({ accountRef: user, ...overrides })),
    });
    const notify = (overrides = {}) => repository.receiveNotification({
        id: 'refund-event', type: 'REFUND', kind: 'refund', store: 'APP_STORE', environment: 'SANDBOX',
        transactionId: 'transaction-1', storeProductId: 'ios.coin100', eventAt: new Date(1760000100000), ...overrides,
    });
    const count = async (table) => (await client.query(`select count(*)::int as count from ${table}`)).rows[0].count;
    const balance = async () => Number((await client.query('select balance from coin_accounts where user_id = $1', [userId])).rows[0].balance);
    return { client, service, repository, db, buy, notify, count, balance };
}

test('purchase, replay, refund and reversal update the ledger atomically', async (t) => {
    const { client, buy, notify, count, balance, db } = await setup(t);
    const products = await createProductService(createProductRepository(db), true).list();
    assert.equal(products.length, 1);
    assert.equal(products[0].productId, 'coin_100');
    assert.equal(products[0].coins, 100);
    assert.equal('price' in products[0], false);

    const first = await buy();
    assert.equal(first.replayed, false);
    assert.equal(first.balance, 100);
    const replay = await buy();
    assert.equal(replay.replayed, true);
    assert.equal(replay.payment.id, first.payment.id);
    await assert.rejects(buy({ storeProductId: 'changed-product' }), { code: 'STORE_TRANSACTION_CONFLICT' });
    assert.equal(await balance(), 100);
    assert.equal(await count('payments'), 1);
    assert.equal(await count('coin_transactions'), 1);
    const payment = (await client.query('select * from payments')).rows[0];
    assert.equal(payment.provider, 'store:SANDBOX:APP_STORE');
    assert.equal(payment.environment, 'SANDBOX');
    assert.equal(payment.store_account_ref, userId);
    assert.equal(payment.price_minor, 199);
    assert.equal(payment.provider_transaction_id, 'transaction-1');

    await notify();
    await notify();
    assert.equal(await balance(), 0);
    assert.equal((await client.query('select status from refund_reviews')).rows[0].status, 'automatic');
    assert.equal((await client.query('select status from payments')).rows[0].status, 'refunded');
    await assert.rejects(buy(), { code: 'PURCHASE_NOT_VALID' });
    assert.equal(await balance(), 0);

    await notify({ id: 'reversal-event', type: 'REFUND_REVERSED', kind: 'refund_reversed' });
    assert.equal(await balance(), 100);
    assert.equal((await client.query('select status from payments')).rows[0].status, 'succeeded');
    assert.equal(await count('coin_transactions'), 3);
    assert.equal((await buy()).replayed, true);
});

test('a refund before the credit blocks the purchase; unknown products and users are rejected', async (t) => {
    const { client, buy, notify, balance, count } = await setup(t);
    await notify({ id: 'early-refund' });
    assert.equal((await client.query("select status from store_events where event_id = 'early-refund'")).rows[0].status, 'review');
    await assert.rejects(buy(), { code: 'PURCHASE_NOT_VALID' });
    await assert.rejects(buy({ storeProductId: 'unknown', transactionId: 'other' }), { code: 'STORE_PRODUCT_UNKNOWN' });
    const stranger = '00000000-0000-4000-8000-000000000001';
    await assert.rejects(buy({ transactionId: 'third' }, stranger), { code: 'COIN_ACCOUNT_NOT_FOUND' });
    assert.equal(await balance(), 0);
    assert.equal(await count('payments'), 0);
});

test('a transaction already credited to one account cannot be claimed by another', async (t) => {
    const { client, buy, balance, count } = await setup(t);
    const other = '5b0ab471-27e8-47d8-a81d-a919c8fb9200';
    await client.query('insert into users (id, name, normalized_name) values ($1, $2, $3)', [other, 'Other', 'other']);
    await client.query('insert into coin_accounts (user_id) values ($1)', [other]);
    await buy();
    await assert.rejects(buy({}, other), { code: 'STORE_TRANSACTION_CONFLICT' });
    assert.equal(await balance(), 100);
    assert.equal(await count('payments'), 1);
});

test('production and sandbox transactions are stored under separate providers', async (t) => {
    const { client, repository } = await setup(t);
    const service = createStorePurchaseService({
        repository, mode: 'live',
        verifiers: { ios: { store: 'APP_STORE', async verify({ transaction }) { return { ...JSON.parse(transaction), purchasedAt: new Date(1760000000000) }; } } },
    });
    await service.purchase(userId, {
        requestId: randomUUID(), platform: 'ios', productId: 'ios.coin100',
        transaction: JSON.stringify(verified({ environment: 'PRODUCTION' })),
    });
    assert.equal((await client.query('select provider, environment from payments')).rows[0].provider, 'store:PRODUCTION:APP_STORE');
});

test('a database failure rolls back the payment and ledger', async (t) => {
    const { client, buy, count, balance } = await setup(t);
    await client.exec(`
        create function reject_charge() returns trigger language plpgsql as $$
        begin raise exception 'test failure'; end $$;
        create trigger reject_charge before insert on coin_transactions
        for each row execute function reject_charge();
    `);
    await assert.rejects(buy());
    assert.equal(await count('payments'), 0);
    assert.equal(await count('coin_transactions'), 0);
    assert.equal(await balance(), 0);
});

test('the balance cap rejects a purchase without recording a payment', async (t) => {
    const { client, buy, count } = await setup(t);
    await client.exec('update coin_accounts set balance = 999999950');
    await assert.rejects(buy(), { code: 'COIN_BALANCE_LIMIT' });
    assert.equal(await count('payments'), 0);
});

test('simultaneous submissions through one embedded connection credit exactly once', async (t) => {
    const { buy, count, balance } = await setup(t);
    const results = await Promise.all([buy(), buy(), buy()]);
    assert.equal(results.filter((result) => !result.replayed).length, 1);
    assert.equal(await balance(), 100);
    assert.equal(await count('coin_transactions'), 1);
});

test('insufficient balance leaves a refund entirely for review', async (t) => {
    const { client, buy, notify, balance } = await setup(t);
    await buy();
    await client.exec('update coin_accounts set balance = 20');
    await notify();
    assert.equal(await balance(), 20);
    const review = (await client.query('select status, recovered_coins from refund_reviews')).rows[0];
    assert.equal(review.status, 'pending');
    assert.equal(review.recovered_coins, 0);
});

test('refunds that do not match a payment are held without touching balances', async (t) => {
    const { client, buy, notify, balance } = await setup(t);
    await buy();
    await notify({ id: 'wrong-product', storeProductId: 'ios.coin1000' });
    await notify({ id: 'unknown-transaction', transactionId: 'unknown' });
    await notify({ id: 'ignored-event', type: 'DID_RENEW', kind: 'ignored', environment: null, transactionId: null, storeProductId: null });
    assert.equal(await balance(), 100);
    assert.equal((await client.query("select count(*)::int as count from store_events where status = 'review'")).rows[0].count, 2);
    assert.equal((await client.query("select count(*)::int as count from store_events where status = 'ignored'")).rows[0].count, 1);
    assert.equal((await client.query('select count(*)::int as count from refund_reviews')).rows[0].count, 0);
});

test('a notification ID replayed with different data is a conflict', async (t) => {
    const { buy, notify } = await setup(t);
    await buy();
    await notify();
    await notify();
    await assert.rejects(notify({ transactionId: 'another' }), { code: 'STORE_EVENT_CONFLICT' });
});

test('administrator review recovers only an approved amount, audits it, and can be reversed', async (t) => {
    const { client, buy, notify, db, balance } = await setup(t);
    await buy();
    await client.exec('update coin_accounts set balance = 20');
    await notify();
    const admin = createRefundAdminService(createRefundAdminRepository(db));
    const [review] = await admin.list(50, 0);
    await assert.rejects(admin.decide(userId, review.id, { decision: 'approved', amount: 21, reason: 'Too much' }), { code: 'INVALID_REFUND_AMOUNT' });
    await admin.decide(userId, review.id, { decision: 'approved', amount: 20, reason: 'Partial recovery' });
    await assert.rejects(admin.decide(userId, review.id, { decision: 'approved', amount: 20, reason: 'Repeat' }), { code: 'REFUND_ALREADY_REVIEWED' });
    assert.equal(await balance(), 0);
    const audit = (await client.query('select details from admin_audit_logs')).rows[0];
    assert.equal(audit.details.outstandingCoins, 80);
    await notify({ id: 'reversal-event', type: 'REFUND_REVERSED', kind: 'refund_reversed' });
    assert.equal(await balance(), 20);
});

test('product updates retain historical purchase terms and audit changes', async (t) => {
    const { client, buy, db, balance } = await setup(t);
    const admin = createProductAdminService(createProductAdminRepository(db));
    const input = {
        name: '100 coins revised', description: 'Updated', coinAmount: 100,
        appleProductId: 'ios.coin100.v2', googleProductId: null,
        isActive: true, displayOrder: 1, reason: 'Correct catalog',
    };
    await admin.put(userId, 'coin_100', input);
    await assert.rejects(admin.put(userId, 'coin_500', { ...input, coinAmount: 500 }), { code: 'PRODUCT_CONFLICT' });
    await buy();
    assert.equal(await balance(), 100);
    assert.equal((await client.query('select count(*)::int as count from coin_product_versions')).rows[0].count, 2);
    assert.equal((await client.query('select count(*)::int as count from admin_audit_logs')).rows[0].count, 1);
});

test('migration 0010 keeps legacy payment and event rows under the new names', async (t) => {
    const client = new PGlite();
    t.after(() => client.close());
    await migrate(client, migrations.slice(0, migrations.indexOf('0010_store_payments')));
    await seed(client);
    await client.exec(`
        insert into revenuecat_events (event_id, event_type, environment, store, transaction_id, event_at, payload, status)
        values ('legacy-event', 'NON_RENEWING_PURCHASE', 'SANDBOX', 'APP_STORE', 'legacy-tx', now(), '{}', 'processed');
    `);
    await client.query(
        `insert into payments (user_id, provider, provider_transaction_id, product_id, coin_amount, status, idempotency_key, revenuecat_app_user_id)
         values ($1, 'revenuecat:SANDBOX:APP_STORE', 'legacy-tx', 'coin_100', 100, 'succeeded', 'revenuecat:legacy', $2)`,
        [userId, userId],
    );
    await migrate(client, migrations.slice(migrations.indexOf('0010_store_payments')));
    assert.equal((await client.query("select count(*)::int as count from store_events where event_id = 'legacy-event'")).rows[0].count, 1);
    const payment = (await client.query("select provider, store_account_ref from payments where provider_transaction_id = 'legacy-tx'")).rows[0];
    assert.equal(payment.provider, 'revenuecat:SANDBOX:APP_STORE');
    assert.equal(payment.store_account_ref, userId);
    await assert.rejects(client.query('select 1 from revenuecat_events'));
});

test('database-backed social accounts do not auto-link by email and preserve the last login method', async (t) => {
    const { db } = await setup(t);
    const auth = createAuthService(createAuthRepository(db));
    const social = createSocialRepository(db);
    const existing = await auth.signup({ name: 'Existing', password: 'valid-password', email: 'same@example.test' }, '127.0.0.1');
    const separateIdentity = { provider: 'google', providerAccountId: 'separate', email: 'same@example.test', emailVerified: true };
    const separateUser = await social.findOrCreateUser(separateIdentity);
    assert.notEqual(separateUser.id, existing.id);
    await assert.rejects(social.linkAccount(existing.id, separateIdentity), { code: 'ACCOUNT_LINKED' });
    const linkedIdentity = { ...separateIdentity, providerAccountId: 'linked' };
    await social.linkAccount(existing.id, linkedIdentity);
    await social.linkAccount(existing.id, linkedIdentity);
    const session = await auth.login({ email: 'same@example.test', password: 'valid-password' }, '127.0.0.1');
    assert.equal((await auth.authenticate(session.token)).userId, existing.id);
    await auth.logout(session.token);
    await assert.rejects(auth.authenticate(session.token), { code: 'INVALID_SESSION' });
    await social.unlinkAccount(existing.id, 'email');
    await assert.rejects(social.unlinkAccount(existing.id, 'google'), { code: 'LAST_LOGIN_METHOD' });
    await assert.rejects(auth.login({ email: 'same@example.test', password: 'valid-password' }, '127.0.0.1'), { code: 'INVALID_CREDENTIALS' });
});

test('pending signup does not create an account until a valid email code is consumed', async (t) => {
    const { client, db } = await setup(t);
    const repository = createAuthRepository(db);
    const email = 'pending@example.test';
    const now = new Date('2026-01-01T00:00:00.000Z');
    const codeHash = 'a'.repeat(64);

    await repository.createPendingSignup({
        name: 'Pending',
        normalizedName: 'pending',
        email,
        passwordHash: await hashPassword('valid-password'),
        codeHash,
        expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
        now,
    });
    assert.equal(
        (await client.query('select count(*)::int as count from users where email = $1', [email])).rows[0].count,
        0,
    );
    assert.equal(await repository.completePendingSignup(email, 'b'.repeat(64), now), null);
    assert.equal(
        (await client.query('select count(*)::int as count from users where email = $1', [email])).rows[0].count,
        0,
    );

    const user = await repository.completePendingSignup(email, codeHash, now);
    assert.equal(user.email, email);
    const saved = (await client.query('select email_verified_at from users where email = $1', [email])).rows[0];
    assert.equal(saved.email_verified_at.toISOString(), now.toISOString());
    assert.equal(
        (await client.query('select count(*)::int as count from user_settings where user_id = $1', [user.id])).rows[0].count,
        1,
    );
    assert.equal(
        (await client.query('select count(*)::int as count from coin_accounts where user_id = $1', [user.id])).rows[0].count,
        1,
    );
    assert.equal(
        (await client.query('select count(*)::int as count from pending_signups where email = $1', [email])).rows[0].count,
        0,
    );
});
