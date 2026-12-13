import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { buildApp } from '../dist/application.js';
import { HttpError } from '../dist/lib/http-error.js';
import { createCoinService } from '../dist/modules/coins/service.js';
import { paymentResponseSchema } from '../dist/modules/coins/schemas.js';

test('payment history represents an unavailable store price as null', () => {
    const payment = paymentResponseSchema.parse({
        id: randomUUID(),
        userId: randomUUID(),
        productId: 'coin_100',
        amount: null,
        status: 'succeeded',
        transactionId: 'store-transaction',
        createdAt: new Date(),
    });
    assert.equal(payment.amount, null);
});

function createMemoryCoinRepository(userId, openingBalance) {
    let balance = openingBalance;
    const transactions = new Map();
    return {
        async getAccount(requestedUserId) {
            return requestedUserId === userId ? { userId, balance } : null;
        },
        async listTransactions(requestedUserId, limit, skip) {
            if (requestedUserId !== userId) return [];
            return [...transactions.values()]
                .map(({ transaction }) => transaction)
                .slice(skip, skip + limit);
        },
        async listPayments() {
            return [];
        },
        async spend(requestedUserId, input) {
            if (requestedUserId !== userId) return { status: 'account_not_found' };
            const existing = transactions.get(input.requestId);
            if (existing) {
                if (
                    existing.transaction.amount !== -input.amount ||
                    existing.transaction.description !== input.description
                ) {
                    return { status: 'idempotency_conflict' };
                }
                return {
                    status: 'replayed',
                    balance: existing.balance,
                    transaction: existing.transaction,
                };
            }
            if (balance < input.amount) return { status: 'insufficient_balance' };
            balance -= input.amount;
            const transaction = {
                id: randomUUID(),
                userId,
                amount: -input.amount,
                type: 'spend',
                description: input.description,
                createdAt: new Date(),
            };
            transactions.set(input.requestId, { balance, transaction });
            return { status: 'created', balance, transaction };
        },
    };
}

test('coin API enforces owner scope, fixed spend policy, idempotency, and payment safety', async (t) => {
    const userId = randomUUID();
    const repository = createMemoryCoinRepository(userId, 150);
    const app = buildApp({
        logger: false,
        authService: {
            async authenticate(token) {
                if (token !== 'coin-user-token') {
                    throw new HttpError(401, 'INVALID_SESSION', 'Invalid or expired session.');
                }
                return { userId, role: 'user' };
            },
        },
        userService: {
            async getById() {
                throw new HttpError(404, 'USER_NOT_FOUND', 'User not found.');
            },
            async deleteAccount() {},
        },
        coinService: createCoinService(repository, 100),
    });
    t.after(() => app.close());

    const headers = { authorization: 'Bearer coin-user-token' };
    const account = await app.inject({
        method: 'GET',
        url: `/coin-account?userId=${userId}`,
        headers,
    });
    assert.equal(account.statusCode, 200);
    assert.equal(account.json().balance, 150);

    const products = await app.inject({ method: 'GET', url: '/v1/coin-products', headers });
    assert.deepEqual(
        products.json().map(({ productId, coins, price }) => ({ productId, coins, price })),
        [
            { productId: 'coin_50', coins: 50, price: 600 },
            { productId: 'coin_100', coins: 100, price: 1100 },
        ],
    );

    const requestId = randomUUID();
    const spendPayload = {
        requestId,
        amount: 100,
        description: '알람 문제 오답',
    };
    const spent = await app.inject({
        method: 'POST',
        url: '/coin-transactions',
        headers,
        payload: spendPayload,
    });
    assert.equal(spent.statusCode, 201);
    assert.equal(spent.json().balance, 50);
    assert.equal(spent.json().transaction.amount, -100);

    const replay = await app.inject({
        method: 'POST',
        url: '/v1/coin-transactions',
        headers,
        payload: spendPayload,
    });
    assert.equal(replay.statusCode, 200);
    assert.deepEqual(replay.json(), spent.json());

    const conflict = await app.inject({
        method: 'POST',
        url: '/v1/coin-transactions',
        headers,
        payload: { ...spendPayload, description: '알람 문제 포기' },
    });
    assert.equal(conflict.statusCode, 409);

    const arbitraryAmount = await app.inject({
        method: 'POST',
        url: '/v1/coin-transactions',
        headers,
        payload: { ...spendPayload, requestId: randomUUID(), amount: 50 },
    });
    assert.equal(arbitraryAmount.statusCode, 400);

    const insufficient = await app.inject({
        method: 'POST',
        url: '/v1/coin-transactions',
        headers,
        payload: { ...spendPayload, requestId: randomUUID(), amount: 100 },
    });
    assert.equal(insufficient.statusCode, 409);
    assert.equal(insufficient.json().error.code, 'INSUFFICIENT_BALANCE');

    const hiddenAccount = await app.inject({
        method: 'GET',
        url: `/v1/coin-account?userId=${randomUUID()}`,
        headers,
    });
    assert.equal(hiddenAccount.statusCode, 404);
    const history = await app.inject({
        method: 'GET',
        url: `/v1/coin-transactions?userId=${userId}`,
        headers,
    });
    assert.equal(history.statusCode, 200);
    assert.equal(history.json().length, 1);

    const purchase = await app.inject({
        method: 'POST',
        url: '/v1/payments',
        headers,
        payload: { requestId: randomUUID(), productId: 'coin_50' },
    });
    assert.equal(purchase.statusCode, 503);
    assert.equal(purchase.json().error.code, 'PAYMENT_PROVIDER_UNAVAILABLE');
});

test('mock coin purchases only appear and succeed for allowlisted accounts', async (t) => {
    const allowedUserId = randomUUID();
    const deniedUserId = randomUUID();
    const purchaseCalls = [];
    const repository = {
        async mockPurchase(userId, input) {
            purchaseCalls.push({ userId, input });
            return {
                status: 'created',
                balance: input.coins,
                transaction: {
                    id: randomUUID(),
                    userId,
                    amount: input.coins,
                    type: 'charge',
                    description: '개발용 테스트 코인 충전',
                    createdAt: new Date(),
                },
                payment: {
                    id: randomUUID(),
                    userId,
                    productId: input.productId,
                    amount: 0,
                    status: 'succeeded',
                    transactionId: 'mock-transaction',
                    createdAt: new Date(),
                },
            };
        },
    };
    const service = createCoinService(repository, 100, true, new Set([allowedUserId]));
    const app = buildApp({
        logger: false,
        authService: {
            async authenticate(token) {
                if (token === 'allowed') return { userId: allowedUserId, role: 'user' };
                if (token === 'denied') return { userId: deniedUserId, role: 'user' };
                throw new HttpError(401, 'INVALID_SESSION', 'Invalid or expired session.');
            },
        },
        userService: {
            async getById() {
                throw new HttpError(404, 'USER_NOT_FOUND', 'User not found.');
            },
            async deleteAccount() {},
        },
        coinService: service,
    });
    t.after(() => app.close());

    const allowedHeaders = { authorization: 'Bearer allowed' };
    const deniedHeaders = { authorization: 'Bearer denied' };
    const allowedProducts = await app.inject({
        method: 'GET',
        url: '/v1/coin-products',
        headers: allowedHeaders,
    });
    const deniedProducts = await app.inject({
        method: 'GET',
        url: '/v1/coin-products',
        headers: deniedHeaders,
    });
    assert.equal(allowedProducts.json()[0].purchaseMode, 'mock');
    assert.equal(deniedProducts.json()[0].purchaseMode, 'disabled');

    const deniedPurchase = await app.inject({
        method: 'POST',
        url: '/v1/payments',
        headers: deniedHeaders,
        payload: { requestId: randomUUID(), productId: 'coin_50' },
    });
    assert.equal(deniedPurchase.statusCode, 403);
    assert.equal(deniedPurchase.json().error.code, 'MOCK_PURCHASE_NOT_ALLOWED');
    assert.equal(purchaseCalls.length, 0);

    const allowedPurchase = await app.inject({
        method: 'POST',
        url: '/v1/payments',
        headers: allowedHeaders,
        payload: { requestId: randomUUID(), productId: 'coin_50' },
    });
    assert.equal(allowedPurchase.statusCode, 200);
    assert.equal(allowedPurchase.json().balance, 50);
    assert.equal(purchaseCalls.length, 1);
    assert.equal(purchaseCalls[0].userId, allowedUserId);
});
