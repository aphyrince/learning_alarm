import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { createRevenueCatRepository } from '../dist/modules/payments/repository.js';
import { createRevenueCatService } from '../dist/modules/payments/service.js';
import { createProductRepository, createProductService } from '../dist/modules/payments/products.js';
import { createRefundAdminRepository, createRefundAdminService } from '../dist/modules/payments/refund-admin.js';
import { createProductAdminRepository, createProductAdminService } from '../dist/modules/payments/product-admin.js';
import { createAuthRepository } from '../dist/modules/auth/repository.js';
import { createAuthService } from '../dist/modules/auth/service.js';
import { createSocialRepository } from '../dist/modules/auth/social-repository.js';

const userId = '3d7ab471-27e8-47d8-a81d-a919c8fb9289';
const purchase = {
    api_version: '1.0',
    event: {
        id: 'purchase-event', type: 'NON_RENEWING_PURCHASE',
        event_timestamp_ms: 1760000000000, purchased_at_ms: 1760000000000,
        app_id: 'app-1', environment: 'SANDBOX', store: 'APP_STORE',
        transaction_id: 'transaction-1', product_id: 'ios.coin100',
        app_user_id: userId, price_in_purchased_currency: 1.99, currency: 'USD',
    },
};

async function setup(t) {
    const client = new PGlite();
    t.after(() => client.close());
    for (const migration of ['0000_faithful_blizzard', '0001_great_proudstar', '0002_strong_victor_mancha', '0003_sad_fat_cobra', '0004_nosy_titania']) {
        await client.exec(await readFile(new URL(`../drizzle/${migration}.sql`, import.meta.url), 'utf8'));
    }
    await client.query('insert into users (id, name, normalized_name) values ($1, $2, $3)', [userId, 'Test', 'test']);
    await client.query('insert into coin_accounts (user_id) values ($1)', [userId]);
    await client.exec(`
        insert into coin_products (product_code) values ('coin_100');
        insert into coin_product_versions
            (product_id, name, description, coin_amount, apple_product_id, is_active, valid_from)
        select id, '100 coins', 'Test', 100, 'ios.coin100', true, '2020-01-01' from coin_products;
    `);
    const db = drizzle(client);
    const service = createRevenueCatService(createRevenueCatRepository(db), new Set(['app-1']));
    return { client, service, db };
}

test('purchase, duplicate transaction, refund and reversal update the ledger atomically', async (t) => {
    const { client, service, db } = await setup(t);
    const products = await createProductService(createProductRepository(db), true).list();
    assert.equal(products.length, 1);
    assert.equal(products[0].productId, 'coin_100');
    assert.equal(products[0].coins, 100);
    assert.equal('price' in products[0], false);
    await service.receive(purchase);
    await service.receive(purchase);
    await assert.rejects(
        service.receive({ ...purchase, event: { ...purchase.event, product_id: 'changed-product' } }),
        { code: 'WEBHOOK_EVENT_CONFLICT' },
    );
    await service.receive({ ...purchase, event: { ...purchase.event, id: 'duplicate-event' } });
    assert.equal((await client.query('select balance from coin_accounts')).rows[0].balance, 100);
    assert.equal((await client.query('select count(*)::int as count from payments')).rows[0].count, 1);
    assert.equal((await client.query('select count(*)::int as count from coin_transactions')).rows[0].count, 1);
    const refund = {
        ...purchase,
        event: { ...purchase.event, id: 'refund-event', type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT', price_in_purchased_currency: -1.99 },
    };
    await service.receive(refund);
    await service.receive(refund);
    assert.equal((await client.query('select balance from coin_accounts')).rows[0].balance, 0);
    assert.equal((await client.query('select status from refund_reviews')).rows[0].status, 'automatic');
    await service.receive({ ...purchase, event: { ...purchase.event, id: 'reversal-event', type: 'REFUND_REVERSED' } });
    assert.equal((await client.query('select balance from coin_accounts')).rows[0].balance, 100);
    assert.equal((await client.query('select count(*)::int as count from coin_transactions')).rows[0].count, 3);
});

test('out-of-order refunds and invalid purchases are held without crediting', async (t) => {
    const { client, service } = await setup(t);
    await service.receive({
        ...purchase,
        event: { ...purchase.event, id: 'early-refund', type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT', price_in_purchased_currency: -1.99 },
    });
    await service.receive(purchase);
    await service.receive({
        ...purchase,
        event: { ...purchase.event, id: 'bad-product', transaction_id: 'other-transaction', product_id: 'unknown' },
    });
    await service.receive({
        ...purchase,
        event: { ...purchase.event, id: 'bad-user', transaction_id: 'third-transaction', app_user_id: '00000000-0000-4000-8000-000000000001' },
    });
    assert.equal((await client.query('select balance from coin_accounts')).rows[0].balance, 0);
    assert.equal((await client.query("select count(*)::int as count from revenuecat_events where status = 'review'")).rows[0].count, 4);
});

test('a database failure rolls back the event, payment and ledger', async (t) => {
    const { client, service } = await setup(t);
    await client.exec(`
        create function reject_charge() returns trigger language plpgsql as $$
        begin raise exception 'test failure'; end $$;
        create trigger reject_charge before insert on coin_transactions
        for each row execute function reject_charge();
    `);
    await assert.rejects(service.receive(purchase));
    assert.equal((await client.query('select count(*)::int as count from revenuecat_events')).rows[0].count, 0);
    assert.equal((await client.query('select count(*)::int as count from payments')).rows[0].count, 0);
    assert.equal((await client.query('select balance from coin_accounts')).rows[0].balance, 0);
});

test('insufficient balance leaves refund entirely for review', async (t) => {
    const { client, service } = await setup(t);
    await service.receive(purchase);
    await client.exec('update coin_accounts set balance = 20');
    await service.receive({
        ...purchase,
        event: { ...purchase.event, id: 'refund-event', type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT', price_in_purchased_currency: -1.99 },
    });
    assert.equal((await client.query('select balance from coin_accounts')).rows[0].balance, 20);
    const review = (await client.query('select status, recovered_coins from refund_reviews')).rows[0];
    assert.equal(review.status, 'pending');
    assert.equal(review.recovered_coins, 0);
});

test('partial or unverifiable refunds do not automatically remove coins', async (t) => {
    const { client, service } = await setup(t);
    await service.receive(purchase);
    await service.receive({
        ...purchase,
        event: { ...purchase.event, id: 'partial-refund', type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT', price_in_purchased_currency: -0.99 },
    });

    assert.equal((await client.query('select balance from coin_accounts')).rows[0].balance, 100);
    assert.equal((await client.query('select status from refund_reviews')).rows[0].status, 'pending');
});

test('multi-unit purchases are held for refund review instead of assuming refund quantity', async (t) => {
    const { client, service } = await setup(t);
    await service.receive({ ...purchase, event: { ...purchase.event, quantity: 2 } });
    await service.receive({
        ...purchase,
        event: { ...purchase.event, id: 'refund-event', type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT', price_in_purchased_currency: -1.99 },
    });
    assert.equal((await client.query('select balance from coin_accounts')).rows[0].balance, 200);
    assert.equal((await client.query('select status from refund_reviews')).rows[0].status, 'pending');
});

test('simultaneous deliveries through one embedded connection do not duplicate credits', async (t) => {
    const { client, service } = await setup(t);
    await Promise.all([
        service.receive(purchase),
        service.receive({ ...purchase, event: { ...purchase.event, id: 'simultaneous-duplicate' } }),
    ]);
    assert.equal((await client.query('select balance from coin_accounts')).rows[0].balance, 100);
    assert.equal((await client.query('select count(*)::int as count from coin_transactions')).rows[0].count, 1);
});

test('administrator review recovers only an approved amount, audits it, and can be reversed', async (t) => {
    const { client, service, db } = await setup(t);
    await service.receive(purchase);
    await client.exec('update coin_accounts set balance = 20');
    await service.receive({
        ...purchase,
        event: { ...purchase.event, id: 'refund-event', type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT', price_in_purchased_currency: -1.99 },
    });
    const admin = createRefundAdminService(createRefundAdminRepository(db));
    const [review] = await admin.list(50, 0);
    await assert.rejects(admin.decide(userId, review.id, { decision: 'approved', amount: 21, reason: 'Too much' }), { code: 'INVALID_REFUND_AMOUNT' });
    await admin.decide(userId, review.id, { decision: 'approved', amount: 20, reason: 'Partial recovery' });
    await assert.rejects(admin.decide(userId, review.id, { decision: 'approved', amount: 20, reason: 'Repeat' }), { code: 'REFUND_ALREADY_REVIEWED' });
    assert.equal((await client.query('select balance from coin_accounts')).rows[0].balance, 0);
    const audit = (await client.query('select details from admin_audit_logs')).rows[0];
    assert.equal(audit.details.outstandingCoins, 80);
    await service.receive({ ...purchase, event: { ...purchase.event, id: 'reversal-event', type: 'REFUND_REVERSED' } });
    assert.equal((await client.query('select balance from coin_accounts')).rows[0].balance, 20);
});

test('product updates retain historical purchase terms and audit changes', async (t) => {
    const { client, service, db } = await setup(t);
    const admin = createProductAdminService(createProductAdminRepository(db));
    const input = {
        name: '100 coins revised', description: 'Updated', coinAmount: 100,
        appleProductId: 'ios.coin100.v2', googleProductId: null,
        isActive: true, displayOrder: 1, reason: 'Correct catalog',
    };
    await admin.put(userId, 'coin_100', input);
    await assert.rejects(admin.put(userId, 'coin_500', { ...input, coinAmount: 500 }), { code: 'PRODUCT_CONFLICT' });
    await service.receive(purchase);
    assert.equal((await client.query('select balance from coin_accounts')).rows[0].balance, 100);
    assert.equal((await client.query('select count(*)::int as count from coin_product_versions')).rows[0].count, 2);
    assert.equal((await client.query('select count(*)::int as count from admin_audit_logs')).rows[0].count, 1);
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
    const session = await auth.login({ name: 'Existing', password: 'valid-password' }, '127.0.0.1');
    assert.equal((await auth.authenticate(session.token)).userId, existing.id);
    await auth.logout(session.token);
    await assert.rejects(auth.authenticate(session.token), { code: 'INVALID_SESSION' });
    await social.unlinkAccount(existing.id, 'email');
    await assert.rejects(social.unlinkAccount(existing.id, 'google'), { code: 'LAST_LOGIN_METHOD' });
    await assert.rejects(auth.login({ name: 'Existing', password: 'valid-password' }, '127.0.0.1'), { code: 'INVALID_CREDENTIALS' });
});
