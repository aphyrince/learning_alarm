import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { buildApp } from '../dist/application.js';
import { HttpError } from '../dist/lib/http-error.js';
import { createQuestionPriceRepository, createQuestionPriceService } from '../dist/modules/recommendations/price-admin.js';

test('only an admin can change pricing and each change records an audit entry', async (t) => {
    const client = new PGlite();
    t.after(() => client.close());
    const migrations = [
        '0000_faithful_blizzard', '0001_great_proudstar', '0002_strong_victor_mancha',
        '0003_sad_fat_cobra', '0004_nosy_titania', '0005_eminent_marten_broadcloak',
        '0006_odd_madame_web', '0007_jazzy_jean_grey',
    ];
    for (const migration of migrations) {
        await client.exec(await readFile(new URL(`../drizzle/${migration}.sql`, import.meta.url), 'utf8'));
    }
    const adminId = randomUUID();
    const userId = randomUUID();
    await client.query('insert into users (id, name, normalized_name) values ($1, $2, $3), ($4, $5, $6)',
        [adminId, 'Admin', 'admin', userId, 'User', 'user']);
    const app = buildApp({
        logger: false,
        authService: { async authenticate(token) {
            if (token === 'admin') return { userId: adminId, role: 'admin' };
            if (token === 'user') return { userId, role: 'user' };
            throw new HttpError(401, 'INVALID_SESSION', 'Invalid session.');
        } },
        userService: {},
        questionPriceService: createQuestionPriceService(createQuestionPriceRepository(drizzle(client))),
    });
    t.after(() => app.close());
    const admin = { authorization: 'Bearer admin' };
    const user = { authorization: 'Bearer user' };
    const url = '/v1/admin/question-request-price';
    const initial = await app.inject({ method: 'GET', url, headers: admin });
    assert.equal(initial.statusCode, 200);
    assert.equal(initial.json().price, 1);
    assert.equal(initial.json().penalty, 1);
    assert.equal((await app.inject({ method: 'GET', url })).statusCode, 401);
    assert.equal((await app.inject({ method: 'GET', url, headers: user })).statusCode, 403);
    assert.equal((await app.inject({ method: 'PUT', url, headers: user,
        payload: { price: 2, penalty: 3, reason: 'adjustment' } })).statusCode, 403);
    assert.equal((await app.inject({ method: 'PUT', url, headers: admin,
        payload: { price: 0, penalty: 3, reason: 'adjustment' } })).statusCode, 400);
    assert.equal((await app.inject({ method: 'PUT', url, headers: admin,
        payload: { price: 2, penalty: 0, reason: 'adjustment' } })).statusCode, 400);
    const changed = await app.inject({ method: 'PUT', url, headers: admin,
        payload: { price: 2, penalty: 3, reason: 'adjustment' } });
    assert.equal(changed.statusCode, 200, changed.body);
    assert.equal(changed.json().price, 2);
    assert.equal(changed.json().penalty, 3);
    const rows = await client.query('select actor_user_id, details from admin_audit_logs where action = $1',
        ['question_request_price_updated']);
    assert.equal(rows.rows.length, 1);
    assert.equal(rows.rows[0].actor_user_id, adminId);
    assert.deepEqual(rows.rows[0].details, { previousPrice: 1, price: 2, previousPenalty: 1, penalty: 3 });
});
