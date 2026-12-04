import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { createPreparationPayments } from '../dist/modules/recommendations/preparation-payments.js';

async function setup(t, balance) {
    const client = new PGlite();
    t.after(() => client.close());
    for (const migration of [
        '0000_faithful_blizzard', '0001_great_proudstar', '0002_strong_victor_mancha',
        '0003_sad_fat_cobra', '0004_nosy_titania', '0005_eminent_marten_broadcloak',
        '0006_odd_madame_web', '0007_jazzy_jean_grey', '0008_dear_bloodaxe',
    ]) await client.exec(await readFile(new URL(`../drizzle/${migration}.sql`, import.meta.url), 'utf8'));
    const userId = randomUUID();
    await client.query('insert into users (id, name, normalized_name) values ($1, $2, $3)', [userId, 'Test', 'test']);
    await client.query('insert into coin_accounts (user_id, balance) values ($1, $2)', [userId, balance]);
    return { client, userId, payments: createPreparationPayments(drizzle(client)) };
}

const request = () => ({ localAlarmId: randomUUID(), requestId: randomUUID(), requestHash: 'a'.repeat(64) });
const balance = async (client) => Number((await client.query('select balance from coin_accounts')).rows[0].balance);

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
