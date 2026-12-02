import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Pool } from '@neondatabase/serverless';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/neon-serverless';
import { createRevenueCatRepository } from '../dist/modules/payments/repository.js';
import { createRevenueCatService } from '../dist/modules/payments/service.js';

const enabled = Boolean(process.env.TEST_DATABASE_URL) &&
    process.env.ALLOW_TEST_DATABASE_SCHEMA_CREATE === '1';

test('PostgreSQL concurrent webhook transactions and rollback', { skip: !enabled }, async (t) => {
    const schema = `payment_test_${randomUUID().replaceAll('-', '')}`;
    const quotedSchema = `"${schema}"`;
    const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 3 });
    let client;
    let schemaCreated = false;
    t.after(async () => {
        try {
            if (client && schemaCreated) await client.query(`DROP SCHEMA ${quotedSchema} CASCADE`);
        } finally {
            client?.release();
            await pool.end();
        }
    });
    client = await pool.connect();
    await client.query(`CREATE SCHEMA ${quotedSchema}`);
    schemaCreated = true;
    await client.query(`SET search_path TO ${quotedSchema}`);
    for (const migration of ['0000_faithful_blizzard', '0001_great_proudstar', '0002_strong_victor_mancha', '0003_sad_fat_cobra', '0004_nosy_titania']) {
        const source = await readFile(new URL(`../drizzle/${migration}.sql`, import.meta.url), 'utf8');
        for (const statement of source.replaceAll('"public".', `${quotedSchema}.`).split('--> statement-breakpoint')) {
            if (statement.trim()) await client.query(statement);
        }
    }
    const userId = randomUUID();
    await client.query('insert into users (id, name, normalized_name) values ($1, $2, $3)', [userId, 'Test', 'test']);
    await client.query('insert into coin_accounts (user_id) values ($1)', [userId]);
    await client.query("insert into coin_products (product_code) values ('coin_100')");
    await client.query(`
        insert into coin_product_versions (product_id, name, description, coin_amount, apple_product_id, is_active, valid_from)
        select id, '100 coins', 'Test', 100, 'ios.coin100', true, '2020-01-01' from coin_products
    `);
    const db = drizzle(pool);
    const scopedDb = {
        transaction: (callback) => db.transaction(async (tx) => {
            await tx.execute(sql.raw(`SET LOCAL search_path TO ${quotedSchema}`));
            return callback(tx);
        }),
    };
    const service = createRevenueCatService(createRevenueCatRepository(scopedDb), new Set(['app-1']));
    const event = {
        id: 'purchase-event', type: 'NON_RENEWING_PURCHASE',
        event_timestamp_ms: 1760000000000, purchased_at_ms: 1760000000000,
        app_id: 'app-1', environment: 'SANDBOX', store: 'APP_STORE',
        transaction_id: 'transaction-1', product_id: 'ios.coin100',
        app_user_id: userId, price_in_purchased_currency: 1.99, currency: 'USD',
    };
    await Promise.all(Array.from({ length: 10 }, (_, i) =>
        service.receive({ api_version: '1.0', event: { ...event, id: `purchase-${i}` } }),
    ));
    assert.equal(Number((await client.query('select balance from coin_accounts')).rows[0].balance), 100);
    assert.equal(Number((await client.query('select count(*) as count from coin_transactions')).rows[0].count), 1);
    await Promise.all(Array.from({ length: 10 }, (_, i) =>
        service.receive({
            api_version: '1.0',
            event: { ...event, id: `refund-${i}`, type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT', price_in_purchased_currency: -1.99 },
        }),
    ));
    assert.equal(Number((await client.query('select balance from coin_accounts')).rows[0].balance), 0);
    assert.equal(Number((await client.query('select count(*) as count from coin_transactions')).rows[0].count), 2);
    await client.query(`create function reject_charge() returns trigger language plpgsql as $$
        begin raise exception 'test failure'; end $$`);
    await client.query('create trigger reject_charge before insert on coin_transactions for each row execute function reject_charge()');
    await assert.rejects(service.receive({
        api_version: '1.0', event: { ...event, id: 'rollback-event', transaction_id: 'transaction-2' },
    }));
    assert.equal(Number((await client.query("select count(*) as count from revenuecat_events where event_id = 'rollback-event'")).rows[0].count), 0);
    assert.equal(Number((await client.query('select count(*) as count from payments')).rows[0].count), 1);
});
