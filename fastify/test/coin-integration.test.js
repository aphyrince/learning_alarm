import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, mock } from 'node:test';
import mongoose from 'mongoose';
import { buildApp } from '../dist/app.js';
import { CoinAccount } from '../dist/schemas/coinAccount.js';
import { CoinTransaction } from '../dist/schemas/coinTransaction.js';
import { Password } from '../dist/schemas/password.js';
import { Payment } from '../dist/schemas/payment.js';
import { Session } from '../dist/schemas/session.js';
import { User } from '../dist/schemas/user.js';

test('standalone MongoDB: coin operations and retryable account deletion', {
    skip: process.env.COIN_INTEGRATION_TEST !== '1',
}, async () => {
    assert.ok(process.env.MONGODB_URI, 'MONGODB_URI is required');
    await mongoose.connect(process.env.MONGODB_URI, {
        dbName: 'studyalarm1_dev', serverSelectionTimeoutMS: 10000,
    });
    const app = buildApp();
    const name = `coin-test-${randomUUID()}`;
    let userId;
    try {
        const signup = await app.inject({
            method: 'POST', url: '/auth/signup',
            payload: { name, password: 'integration-password' },
        });
        assert.equal(signup.statusCode, 201);
        userId = signup.json().id;
        const account = await CoinAccount.findOne({ userId });
        assert.equal(account.balance, 0);

        const login = await app.inject({
            method: 'POST', url: '/auth/login',
            payload: { name, password: 'integration-password' },
        });
        assert.equal(login.statusCode, 200);
        const headers = { authorization: `Bearer ${login.json().token}` };
        assert.equal((await app.inject({ method: 'GET', url: '/coin-products' })).statusCode, 401);
        assert.equal((await app.inject({
            method: 'POST', url: '/coin-transactions', headers,
            payload: { requestId: randomUUID(), amount: -1, description: 'invalid' },
        })).statusCode, 400);
        await CoinTransaction.create({
            userId, amount: 10, type: '충전', description: '기존 내역', createdAt: new Date('2020-01-01'),
        });
        await Payment.create({
            userId, productId: 'legacy', amount: 100, status: '완료',
            transactionId: 'legacy-integration-test', createdAt: new Date('2020-01-01'),
        });
        const charge = { requestId: randomUUID(), productId: 'coin_100' };
        const postCharge = () => app.inject({ method: 'POST', url: '/payments', headers, payload: charge });
        const [first, retry] = await Promise.all([postCharge(), postCharge()]);
        assert.deepEqual([first.statusCode, retry.statusCode].sort(), [200, 201]);
        assert.deepEqual(first.json(), retry.json());
        assert.equal(first.json().balance, 100);
        assert.equal(first.json().payment.amount, 1100);
        const caseRetry = await app.inject({
            method: 'POST', url: '/payments', headers,
            payload: { ...charge, requestId: charge.requestId.toUpperCase() },
        });
        assert.equal(caseRetry.statusCode, 200);
        assert.deepEqual(caseRetry.json(), first.json());
        assert.equal((await app.inject({
            method: 'POST', url: '/payments', headers,
            payload: { ...charge, productId: 'coin_50' },
        })).statusCode, 409);

        const spend = (requestId) => app.inject({
            method: 'POST', url: '/coin-transactions', headers,
            payload: { requestId, amount: 80, description: '테스트 사용' },
        });
        const [one, two] = await Promise.all([spend(randomUUID()), spend(randomUUID())]);
        assert.deepEqual([one.statusCode, two.statusCode].sort(), [201, 409]);
        const balance = await app.inject({ method: 'GET', url: `/coin-account?userId=${userId}`, headers });
        assert.equal(balance.json().balance, 20);
        const txs = await app.inject({ method: 'GET', url: `/coin-transactions?userId=${userId}`, headers });
        assert.equal(txs.json().length, 3);
        assert.equal(txs.json()[2].description, '기존 내역');
        const page = await app.inject({ method: 'GET', url: `/coin-transactions?userId=${userId}&skip=1&limit=1`, headers });
        assert.deepEqual(page.json(), txs.json().slice(1, 2));
        const payments = await app.inject({ method: 'GET', url: `/payments?userId=${userId}`, headers });
        assert.equal(payments.json().length, 2);

        const fail = mock.method(Payment, 'bulkWrite', async () => { throw new Error('injected failure'); });
        try {
            assert.equal((await app.inject({ method: 'DELETE', url: `/users/${userId}`, headers })).statusCode, 500);
        } finally {
            fail.mock.restore();
        }
        assert.equal((await CoinAccount.findOne({ userId })).deleting, true);
        assert.equal((await spend(randomUUID())).statusCode, 404);
        assert.equal((await app.inject({ method: 'DELETE', url: `/users/${userId}`, headers })).statusCode, 204);
        assert.equal(await CoinAccount.countDocuments({ userId }), 0);
        assert.equal(await User.countDocuments({ _id: userId }), 0);
        assert.equal(await Password.countDocuments({ userId }), 0);
        assert.equal(await Session.countDocuments({ userId }), 0);
        assert.equal(await CoinTransaction.countDocuments({ userId }), 3);
        assert.equal(await Payment.countDocuments({ userId }), 2);
        assert.equal((await app.inject({ method: 'GET', url: '/coin-products', headers })).statusCode, 401);
    } finally {
        const user = userId ? { _id: userId } : await User.findOne({ name });
        if (user) {
            const id = user._id;
            await CoinTransaction.deleteMany({ userId: id });
            await Payment.deleteMany({ userId: id });
            await CoinAccount.deleteMany({ userId: id });
            await Password.deleteMany({ userId: id });
            await Session.deleteMany({ userId: id });
            await User.deleteOne({ _id: id });
        }
        await app.close();
        await mongoose.disconnect();
    }
});
