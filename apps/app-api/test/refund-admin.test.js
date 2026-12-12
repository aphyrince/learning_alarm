import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { buildApp } from '../dist/application.js';

test('refund administration requires the database-backed administrator role', async (t) => {
    const userId = randomUUID();
    const reviewId = randomUUID();
    let calls = 0;
    const app = buildApp({
        logger: false,
        authService: { async authenticate(token) { return { userId, role: token === 'admin' ? 'admin' : 'user' }; } },
        userService: { async getById() {}, async deleteAccount() {} },
        refundAdminService: {
            async list() { calls++; return []; },
            async decide() { calls++; },
        },
        productAdminService: {
            async list() { calls++; return []; },
            async put() { calls++; },
        },
    });
    t.after(() => app.close());
    const denied = await app.inject({ method: 'GET', url: '/v1/admin/refunds', headers: { authorization: 'Bearer user' } });
    assert.equal(denied.statusCode, 403);
    const allowed = await app.inject({ method: 'GET', url: '/v1/admin/refunds', headers: { authorization: 'Bearer admin' } });
    assert.equal(allowed.statusCode, 200);
    const decision = await app.inject({
        method: 'POST', url: `/v1/admin/refunds/${reviewId}`, headers: { authorization: 'Bearer admin' },
        payload: { decision: 'approved', amount: 10, reason: 'Reviewed' },
    });
    assert.equal(decision.statusCode, 204);
    const deniedProduct = await app.inject({ method: 'GET', url: '/v1/admin/coin-products', headers: { authorization: 'Bearer user' } });
    assert.equal(deniedProduct.statusCode, 403);
    const allowedProduct = await app.inject({ method: 'GET', url: '/v1/admin/coin-products', headers: { authorization: 'Bearer admin' } });
    assert.equal(allowedProduct.statusCode, 200);
    assert.equal(calls, 3);
});
