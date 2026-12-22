import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { createPreparationPayments } from '../dist/modules/recommendations/preparation-payments.js';
import { createCoinRepository } from '../dist/modules/coins/repository.js';
import { createCoinService } from '../dist/modules/coins/service.js';
import { createNoticeRepository, createNoticeService } from '../dist/modules/notices/notices.js';
import { buildApp } from '../dist/application.js';

async function setup(t, balance) {
    const client = new PGlite();
    t.after(() => client.close());
    for (const migration of [
        '0000_faithful_blizzard', '0001_great_proudstar', '0002_strong_victor_mancha',
        '0003_sad_fat_cobra', '0004_nosy_titania', '0005_eminent_marten_broadcloak',
        '0006_odd_madame_web', '0007_jazzy_jean_grey', '0008_dear_bloodaxe', '0009_held_preparations',
        '0010_store_payments', '0011_pending_signups', '0012_user_messages', '0013_push_tokens',
    ]) await client.exec(await readFile(new URL(`../drizzle/${migration}.sql`, import.meta.url), 'utf8'));
    const userId = randomUUID();
    await client.query('insert into users (id, name, normalized_name) values ($1, $2, $3)', [userId, 'Test', 'test']);
    await client.query('insert into coin_accounts (user_id, balance) values ($1, $2)', [userId, balance]);
    const db = drizzle(client);
    return { client, userId, payments: createPreparationPayments(db), coinRepository: createCoinRepository(db) };
}

const request = () => ({ localAlarmId: randomUUID(), requestId: randomUUID(), requestHash: 'a'.repeat(64) });
const balance = async (client) => Number((await client.query('select balance from coin_accounts')).rows[0].balance);

test('development mock purchases are atomic, idempotent and reject a changed product', async (t) => {
    const { client, userId, coinRepository } = await setup(t, 0);
    const service = createCoinService(coinRepository, 100, true);
    const input = { requestId: randomUUID(), productId: 'coin_50' };
    const first = await service.createPayment(userId, input);
    const replay = await service.createPayment(userId, input);
    assert.equal(first.balance, 50);
    assert.equal(replay.balance, 50);
    assert.equal(first.transaction.id, replay.transaction.id);
    assert.equal(first.payment.amount, 0);
    assert.equal(await balance(client), 50);
    await assert.rejects(service.createPayment(userId, { ...input, productId: 'coin_100' }), { code: 'IDEMPOTENCY_CONFLICT' });
    assert.equal((await client.query('select count(*)::int as count from coin_transactions')).rows[0].count, 1);
    assert.equal((await client.query('select count(*)::int as count from payments')).rows[0].count, 1);
    await assert.rejects(createCoinService(coinRepository, 100).createPayment(userId, input), { code: 'PAYMENT_PROVIDER_UNAVAILABLE' });
});

test('authenticated notices list excludes deleted entries and supports detail and pagination', async (t) => {
    const { client, userId } = await setup(t, 0);
    const pinned = randomUUID();
    const deleted = randomUUID();
    await client.query('insert into notices (id, title, content, is_pinned) values ($1, $2, $3, true)', [pinned, 'Pinned', 'Content']);
    await client.query('insert into notices (id, title, content, deleted_at) values ($1, $2, $3, now())', [deleted, 'Deleted', 'Content']);
    const service = createNoticeService(createNoticeRepository(drizzle(client)));
    const app = buildApp({
        logger: false,
        authService: { async authenticate() { return { userId, role: 'user' }; } },
        userService: { async getById() { return null; }, async deleteAccount() {} },
        noticeService: service,
    });
    t.after(() => app.close());
    const headers = { authorization: 'Bearer test-token' };
    const list = await app.inject({ method: 'GET', url: '/notices?limit=1&skip=0', headers });
    assert.equal(list.statusCode, 200);
    assert.deepEqual(list.json().map((item) => item.id), [pinned]);
    assert.equal((await app.inject({ method: 'GET', url: `/notices/${pinned}`, headers })).statusCode, 200);
    assert.equal((await app.inject({ method: 'GET', url: `/notices/${deleted}`, headers })).statusCode, 404);
    assert.equal((await app.inject({ method: 'GET', url: '/notices?limit=0', headers })).statusCode, 400);
});

test('prepayment is atomic, idempotent and refunds its original price snapshot on failure', async (t) => {
    const { client, userId, payments } = await setup(t, 2);
    const input = request();
    const first = await payments.reserve(userId, input);
    assert.equal(first.created, true);
    assert.equal(await balance(client), 0);
    assert.equal((await payments.reserve(userId, input)).created, false);
    await assert.rejects(payments.reserve(userId, { ...input, requestHash: 'b'.repeat(64) }), { code: 'IDEMPOTENCY_CONFLICT' });
    const reused = await payments.reserve(userId, { ...input, requestId: randomUUID() });
    assert.equal(reused.preparation.id, first.preparation.id);
    assert.equal(await balance(client), 0);
    await client.query('update question_request_prices set price = 10, penalty = 20');
    await assert.rejects(payments.fail(randomUUID(), first.preparation.id), { code: 'PREPARATION_NOT_FOUND' });
    await payments.fail(userId, first.preparation.id);
    await payments.fail(userId, first.preparation.id);
    assert.equal(await balance(client), 2);
    const ledger = await client.query('select amount, type from coin_transactions order by created_at, id');
    assert.deepEqual(ledger.rows.map((row) => [Number(row.amount), row.type]), [[-2, 'spend'], [2, 'refund']]);
});

test('insufficient balance and refund overflow leave ledger and preparation state unchanged', async (t) => {
    const { client, userId, payments } = await setup(t, 1);
    const input = request();
    await assert.rejects(payments.reserve(userId, input), { code: 'INSUFFICIENT_BALANCE' });
    assert.equal((await client.query('select count(*)::int as count from question_preparations')).rows[0].count, 0);
    await client.query('update coin_accounts set balance = 2');
    const created = await payments.reserve(userId, input);
    await client.query('update coin_accounts set balance = 1000000000');
    await assert.rejects(payments.fail(userId, created.preparation.id), { code: 'COIN_BALANCE_LIMIT' });
    assert.equal(await balance(client), 1_000_000_000);
    assert.equal((await client.query('select status from question_preparations')).rows[0].status, 'pending');
    assert.equal((await client.query('select count(*)::int as count from coin_transactions')).rows[0].count, 1);
});

test('duplicate reservations charge once and distinct alarms cannot overspend', async (t) => {
    const { client, userId, payments } = await setup(t, 2);
    const first = request();
    const second = request();
    const outcomes = await Promise.allSettled([
        payments.reserve(userId, first),
        payments.reserve(userId, first),
        payments.reserve(userId, second),
    ]);
    assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 2);
    const rejected = outcomes.find((result) => result.status === 'rejected');
    assert.equal(rejected.reason.code, 'INSUFFICIENT_BALANCE');
    assert.equal(await balance(client), 0);
    assert.equal((await client.query('select count(*)::int as count from coin_transactions')).rows[0].count, 1);
    assert.equal((await client.query('select count(*)::int as count from question_preparations')).rows[0].count, 1);
});
