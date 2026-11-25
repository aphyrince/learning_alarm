import assert from 'node:assert/strict';
import { after, test, mock } from 'node:test';
import { buildApp } from '../dist/app.js';
import { User } from '../dist/schemas/user.js';
import { Question } from '../dist/schemas/question.js';
import { QuestionAttempt } from '../dist/schemas/questionAttempt.js';
import { CoinAccount } from '../dist/schemas/coinAccount.js';
import { Payment } from '../dist/schemas/payment.js';
import { AlarmHistory } from '../dist/schemas/alarmHistory.js';
import { Password } from '../dist/schemas/password.js';
import { Notice } from '../dist/schemas/notice.js';
import { Session } from '../dist/schemas/session.js';

const app = buildApp();
const userId = '507f1f77bcf86cd799439011';
const questionId = '507f1f77bcf86cd799439012';
process.env.ADMIN_TOKEN = 'test-admin-token';
// 보호된 라우트를 통과하도록 로그인한 사용자 세션을 흉내 낸다.
mock.method(Session, 'findOne', async () => ({ userId, expiresAt: new Date(Date.now() + 60000) }));
mock.method(User, 'exists', async () => ({ _id: userId }));
const inject = (options) => app.inject({ ...options, headers: { authorization: 'Bearer t', 'x-admin-token': 'test-admin-token', ...options.headers } });
after(async () => { await app.close(); });

test('registers the existing routes from each domain', async () => {
    await app.ready();
    const routes = [
        ['GET', '/health'],
        ['GET', '/users/:id'],
        ['GET', '/questions'], ['GET', '/questions/:id'], ['POST', '/questions'],
        ['GET', '/question-attempts'], ['POST', '/question-attempts'],
        ['GET', '/notices'], ['GET', '/notices/:id'], ['POST', '/notices'],
        ['GET', '/alarm-history'], ['POST', '/alarm-history'],
        ['GET', '/coin-account'], ['GET', '/coin-transactions'], ['GET', '/payments'],
    ];
    for (const [method, url] of routes) {
        assert.equal(app.hasRoute({ method, url }), true, `${method} ${url}`);
    }
});

test('notice routes retain sorting, pagination, and shared error handling', async () => {
    const find = mock.method(Notice, 'find', () => ({
        sort: (sort) => {
            assert.deepEqual(sort, { isPinned: -1, createdAt: -1, _id: -1 });
            return { skip: (skip) => {
                assert.equal(skip, 2);
                return { limit: (limit) => {
                    assert.equal(limit, 3);
                    return [];
                } };
            } };
        },
    }));
    try {
        const list = await inject({ method: 'GET', url: '/notices?skip=2&limit=3' });
        assert.equal(list.statusCode, 200);
        assert.deepEqual(list.json(), []);
        const invalid = await inject({ method: 'POST', url: '/notices', payload: {} });
        assert.equal(invalid.statusCode, 400);
        assert.equal(invalid.json().error, 'Invalid request');
    } finally {
        find.mock.restore();
    }
});

test('validates input before accessing the database', async () => {
    const invalidId = await inject({ method: 'GET', url: '/users/not-an-id' });
    assert.equal(invalidId.statusCode, 400);
    const badQuestion = await inject({
        method: 'POST', url: '/questions',
        payload: { topic: 't', prompt: 'p', question: 'q', selections: ['a', 'b'], answer: 'c', explanation: 'e', difficulty: 'easy' },
    });
    assert.equal(badQuestion.statusCode, 400);
    const badHistory = await inject({
        method: 'POST', url: '/alarm-history',
        payload: { alarmId: 'local', userId, questionId, result: 'ok', startedAt: '2026-01-02T00:00:00Z', completedAt: '2026-01-01T00:00:00Z' },
    });
    assert.equal(badHistory.statusCode, 400);
    assert.equal((await inject({ method: 'GET', url: '/payments?userId=bad' })).statusCode, 400);
});

test('calculates answer correctness and rejects invalid selections', async () => {
    const user = mock.method(User, 'findById', async () => ({ id: userId }));
    const question = mock.method(Question, 'findById', async () => ({ selections: ['a', 'b'], answer: 'b' }));
    let created;
    const create = mock.method(QuestionAttempt, 'create', async (value) => { created = value; return value; });
    try {
        const payload = { userId, questionId, submittedAnswer: 'a', solvedAt: '2026-01-01T00:00:00Z', solveTime: 3 };
        const result = await inject({ method: 'POST', url: '/question-attempts', payload: { ...payload, userId: userId.toUpperCase() } });
        assert.equal(result.statusCode, 201);
        assert.equal(created.isCorrect, false);
        assert.equal(created.userId, userId);
        const invalid = await inject({ method: 'POST', url: '/question-attempts', payload: { ...payload, submittedAnswer: 'c' } });
        assert.equal(invalid.statusCode, 400);
        assert.equal(create.mock.callCount(), 1);
    } finally {
        user.mock.restore(); question.mock.restore(); create.mock.restore();
    }
});

test('filters financial reads by user', async () => {
    const account = mock.method(CoinAccount, 'findOne', async (filter) => {
        assert.deepEqual(filter, { userId, deleting: { $ne: true } });
        return null;
    });
    const payments = mock.method(Payment, 'find', (filter) => {
        assert.deepEqual(filter, { userId });
        return { sort: () => ({ limit: () => [] }) };
    });
    try {
        assert.equal((await inject({ method: 'GET', url: `/coin-account?userId=${userId}` })).statusCode, 404);
        assert.deepEqual((await inject({ method: 'GET', url: `/payments?userId=${userId}` })).json(), []);
        assert.equal((await inject({ method: 'POST', url: '/payments', payload: {} })).statusCode, 400);
    } finally {
        account.mock.restore(); payments.mock.restore();
    }
});

test('reference columns are ObjectId refs and serialize as id strings', () => {
    assert.equal(QuestionAttempt.schema.path('userId').options.ref, 'User');
    assert.equal(QuestionAttempt.schema.path('questionId').options.ref, 'Question');
    assert.equal(Payment.schema.path('userId').options.ref, 'User');
    assert.equal(AlarmHistory.schema.path('alarmId').instance, 'String');
    const attempt = new QuestionAttempt({
        userId, questionId, submittedAnswer: 'a', isCorrect: true,
        solvedAt: new Date(), solveTime: 1,
    });
    const json = JSON.parse(JSON.stringify(attempt));
    assert.equal(json.userId, userId);
    assert.equal(json.questionId, questionId);
});

test('password model is unique per user and never serializes the password', () => {
    assert.equal(Password.schema.path('userId').options.ref, 'User');
    assert.equal(Password.schema.path('userId').options.unique, true);
    assert.equal(Password.schema.path('password').options.select, false);
    const json = JSON.parse(JSON.stringify(new Password({ userId, password: 'hashed' })));
    assert.deepEqual(json, { userId });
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
