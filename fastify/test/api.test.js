import assert from 'node:assert/strict';
import { after, test, mock } from 'node:test';
import { buildApp } from '../dist/app.js';
import { User, Question, QuestionAttempt, CoinAccount, Payment } from '../dist/models.js';

const app = buildApp();
const userId = '507f1f77bcf86cd799439011';
const questionId = '507f1f77bcf86cd799439012';
after(async () => { await app.close(); });

test('validates input before accessing the database', async () => {
    const invalidId = await app.inject({ method: 'GET', url: '/users/not-an-id' });
    assert.equal(invalidId.statusCode, 400);
    const badQuestion = await app.inject({
        method: 'POST', url: '/questions',
        payload: { topic: 't', prompt: 'p', question: 'q', selections: ['a', 'b'], answer: 'c', explanation: 'e', difficulty: 'easy' },
    });
    assert.equal(badQuestion.statusCode, 400);
    const badHistory = await app.inject({
        method: 'POST', url: '/alarm-history',
        payload: { alarmId: 'local', userId, questionId, result: 'ok', startedAt: '2026-01-02T00:00:00Z', completedAt: '2026-01-01T00:00:00Z' },
    });
    assert.equal(badHistory.statusCode, 400);
    assert.equal((await app.inject({ method: 'GET', url: '/payments?userId=bad' })).statusCode, 400);
});

test('calculates answer correctness and rejects invalid selections', async () => {
    const user = mock.method(User, 'findById', async () => ({ id: userId }));
    const question = mock.method(Question, 'findById', async () => ({ selections: ['a', 'b'], answer: 'b' }));
    let created;
    const create = mock.method(QuestionAttempt, 'create', async (value) => { created = value; return value; });
    try {
        const payload = { userId, questionId, submittedAnswer: 'a', solvedAt: '2026-01-01T00:00:00Z', solveTime: 3 };
        const result = await app.inject({ method: 'POST', url: '/question-attempts', payload: { ...payload, userId: userId.toUpperCase() } });
        assert.equal(result.statusCode, 201);
        assert.equal(created.isCorrect, false);
        assert.equal(created.userId, userId);
        const invalid = await app.inject({ method: 'POST', url: '/question-attempts', payload: { ...payload, submittedAnswer: 'c' } });
        assert.equal(invalid.statusCode, 400);
        assert.equal(create.mock.callCount(), 1);
    } finally {
        user.mock.restore(); question.mock.restore(); create.mock.restore();
    }
});

test('filters financial reads by user and does not expose writes', async () => {
    const account = mock.method(CoinAccount, 'findOne', async (filter) => {
        assert.deepEqual(filter, { userId });
        return null;
    });
    const payments = mock.method(Payment, 'find', (filter) => {
        assert.deepEqual(filter, { userId });
        return { sort: () => ({ skip: () => ({ limit: () => [] }) }) };
    });
    try {
        assert.equal((await app.inject({ method: 'GET', url: `/coin-account?userId=${userId}` })).statusCode, 404);
        assert.deepEqual((await app.inject({ method: 'GET', url: `/payments?userId=${userId}` })).json(), []);
        assert.equal((await app.inject({ method: 'POST', url: '/payments', payload: {} })).statusCode, 404);
    } finally {
        account.mock.restore(); payments.mock.restore();
    }
});

test('serializes ids and dates in the app shape', () => {
    const user = new User({ name: 'Test', createdAt: new Date('2026-01-01T00:00:00Z') });
    const json = JSON.parse(JSON.stringify(user));
    assert.match(json.id, /^[0-9a-f]{24}$/);
    assert.equal(json.createdAt, '2026-01-01T00:00:00.000Z');
    assert.equal('_id' in json, false);
    const account = JSON.parse(JSON.stringify(new CoinAccount({ userId, balance: 0 })));
    assert.deepEqual(account, { userId, balance: 0 });
});
