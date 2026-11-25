import assert from 'node:assert/strict';
import { after, test, mock } from 'node:test';
import { buildApp } from '../dist/app.js';
import { User } from '../dist/schemas/user.js';
import { CoinAccount } from '../dist/schemas/coinAccount.js';
import { Password } from '../dist/schemas/password.js';
import { Session } from '../dist/schemas/session.js';
import { Notice } from '../dist/schemas/notice.js';
import { hashPassword, verifyPassword } from '../dist/utils/password.js';
import { getBearerToken, hashToken } from '../dist/utils/token.js';

const app = buildApp();
const userId = '507f1f77bcf86cd799439011';
mock.method(User, 'exists', async () => ({ _id: userId }));
after(async () => { await app.close(); });

test('password hashing verifies only the original password', async () => {
    const stored = await hashPassword('correct horse');
    assert.notEqual(stored, 'correct horse');
    assert.equal(await verifyPassword('correct horse', stored), true);
    assert.equal(await verifyPassword('wrong', stored), false);
    assert.equal(await verifyPassword('x', 'malformed'), false);
    assert.equal(getBearerToken('Bearer abc'), 'abc');
    assert.equal(getBearerToken('Basic abc'), undefined);
});

test('login issues a session token and stores only its hash', async () => {
    const saved = await hashPassword('correct horse');
    const user = mock.method(User, 'findOne', async () => new User({ _id: userId, name: 'kim' }));
    const password = mock.method(Password, 'findOne', () => ({ select: async () => ({ password: saved }) }));
    let session;
    const create = mock.method(Session, 'create', async (value) => { session = value; return value; });
    try {
        const ok = await app.inject({ method: 'POST', url: '/auth/login', payload: { name: 'kim', password: 'correct horse' } });
        assert.equal(ok.statusCode, 200);
        const body = ok.json();
        assert.equal(body.user.name, 'kim');
        assert.equal(session.tokenHash, hashToken(body.token));
        assert.notEqual(session.tokenHash, body.token);

        const bad = await app.inject({ method: 'POST', url: '/auth/login', payload: { name: 'kim', password: 'wrong' } });
        assert.equal(bad.statusCode, 401);
        assert.equal(create.mock.callCount(), 1);
    } finally {
        user.mock.restore(); password.mock.restore(); create.mock.restore();
    }
});

test('login rejects unknown users with the same response as a wrong password', async () => {
    const user = mock.method(User, 'findOne', async () => null);
    try {
        const res = await app.inject({ method: 'POST', url: '/auth/login', payload: { name: 'nobody', password: 'whatever1' } });
        assert.equal(res.statusCode, 401);
        assert.deepEqual(res.json(), { error: 'Invalid name or password' });
    } finally {
        user.mock.restore();
    }
});

test('logout deletes the session for the bearer token only', async () => {
    const del = mock.method(Session, 'deleteOne', async (filter) => ({ deletedCount: filter.tokenHash === hashToken('good') ? 1 : 0 }));
    try {
        assert.equal((await app.inject({ method: 'POST', url: '/auth/logout' })).statusCode, 401);
        assert.equal((await app.inject({ method: 'POST', url: '/auth/logout', headers: { authorization: 'Bearer nope' } })).statusCode, 401);
        assert.equal((await app.inject({ method: 'POST', url: '/auth/logout', headers: { authorization: 'Bearer good' } })).statusCode, 204);
    } finally {
        del.mock.restore();
    }
});

test('signup validates input, hashes the password, and rolls back the user on failure', async () => {
    assert.equal((await app.inject({ method: 'POST', url: '/auth/signup', payload: { name: 'kim', password: 'short' } })).statusCode, 400);
    let created;
    const user = mock.method(User, 'create', async (value) => new User({ _id: userId, ...value }));
    const pw = mock.method(Password, 'create', async (value) => { created = value; return value; });
    const account = mock.method(CoinAccount, 'create', async (value) => {
        assert.equal(String(value.userId), userId);
        assert.equal(value.balance, 0);
    });
    const deleteAccount = mock.method(CoinAccount, 'deleteOne', async () => ({}));
    const deletePassword = mock.method(Password, 'deleteOne', async () => ({}));
    const deleteUser = mock.method(User, 'deleteOne', async () => ({}));
    try {
        const ok = await app.inject({ method: 'POST', url: '/auth/signup', payload: { name: 'kim', password: 'long enough pw' } });
        assert.equal(ok.statusCode, 201);
        assert.equal('password' in ok.json(), false);
        assert.notEqual(created.password, 'long enough pw');
        pw.mock.restore();
        const failing = mock.method(Password, 'create', async () => { throw Object.assign(new Error('dup'), { code: 11000 }); });
        const conflict = await app.inject({ method: 'POST', url: '/auth/signup', payload: { name: 'kim', password: 'long enough pw' } });
        assert.equal(conflict.statusCode, 409);
        assert.equal(deleteUser.mock.callCount(), 1);
        assert.equal(deleteAccount.mock.callCount(), 1);
        failing.mock.restore();
    } finally {
        user.mock.restore(); deleteUser.mock.restore(); account.mock.restore(); deleteAccount.mock.restore(); deletePassword.mock.restore();
    }
});

test('signup removes the user if the coin account cannot be created', async () => {
    const user = mock.method(User, 'create', async () => new User({ _id: userId, name: 'failure' }));
    const account = mock.method(CoinAccount, 'create', async () => { throw new Error('injected failure'); });
    const deletePassword = mock.method(Password, 'deleteOne', async () => ({}));
    const deleteAccount = mock.method(CoinAccount, 'deleteOne', async () => ({}));
    const deleteUser = mock.method(User, 'deleteOne', async () => ({}));
    try {
        const response = await app.inject({
            method: 'POST', url: '/auth/signup', payload: { name: 'failure', password: 'long enough pw' },
        });
        assert.equal(response.statusCode, 500);
        assert.equal(deleteUser.mock.callCount(), 1);
        assert.equal(deleteAccount.mock.callCount(), 1);
        assert.equal(deletePassword.mock.callCount(), 1);
    } finally {
        user.mock.restore(); account.mock.restore(); deletePassword.mock.restore();
        deleteAccount.mock.restore(); deleteUser.mock.restore();
    }
});

test('protected routes require a valid session and own-user access', async () => {
    const other = '507f1f77bcf86cd799439099';
    assert.equal((await app.inject({ method: 'GET', url: `/payments?userId=${userId}` })).statusCode, 401);
    const session = mock.method(Session, 'findOne', async (filter) => {
        assert.equal(filter.tokenHash, hashToken('good'));
        return { userId, expiresAt: new Date(Date.now() + 60000) };
    });
    const headers = { authorization: 'Bearer good' };
    try {
        const forbidden = await app.inject({ method: 'GET', url: `/payments?userId=${other}`, headers });
        assert.equal(forbidden.statusCode, 403);
        assert.equal((await app.inject({ method: 'GET', url: `/users/${other}`, headers })).statusCode, 403);
        const history = await app.inject({ method: 'POST', url: '/alarm-history', headers,
            payload: { alarmId: 'a', userId: other, questionId: userId, result: 'ok', startedAt: '2026-01-01T00:00:00Z', completedAt: '2026-01-01T00:01:00Z' } });
        assert.equal(history.statusCode, 403);
    } finally {
        session.mock.restore();
    }
    const expired = mock.method(Session, 'findOne', async () => ({ userId, expiresAt: new Date(Date.now() - 1000) }));
    try {
        assert.equal((await app.inject({ method: 'GET', url: '/notices', headers })).statusCode, 401);
    } finally {
        expired.mock.restore();
    }
});

test('admin-only routes need the ADMIN_TOKEN header', async () => {
    const session = mock.method(Session, 'findOne', async () => ({ userId, expiresAt: new Date(Date.now() + 60000) }));
    const headers = { authorization: 'Bearer good' };
    const payload = { title: 't', content: 'c', isPinned: false };
    try {
        delete process.env.ADMIN_TOKEN;
        assert.equal((await app.inject({ method: 'POST', url: '/notices', headers: { ...headers, 'x-admin-token': 'x' }, payload })).statusCode, 403);
        process.env.ADMIN_TOKEN = 'secret-admin-token';
        assert.equal((await app.inject({ method: 'POST', url: '/notices', headers, payload })).statusCode, 403);
        assert.equal((await app.inject({ method: 'POST', url: '/notices', headers: { ...headers, 'x-admin-token': 'wrong' }, payload })).statusCode, 403);
        const create = mock.method(Notice, 'create', async (value) => value);
        try {
            assert.equal((await app.inject({ method: 'POST', url: '/notices', headers: { ...headers, 'x-admin-token': 'secret-admin-token' }, payload })).statusCode, 201);
        } finally {
            create.mock.restore();
        }
    } finally {
        session.mock.restore();
        delete process.env.ADMIN_TOKEN;
    }
});

test('login is rate limited per IP and name', async () => {
    const user = mock.method(User, 'findOne', async () => null);
    try {
        const attempt = (name) => app.inject({ method: 'POST', url: '/auth/login', payload: { name, password: 'whatever1' } });
        for (let i = 0; i < 5; i++) assert.equal((await attempt('victim')).statusCode, 401);
        assert.equal((await attempt('victim')).statusCode, 429);
        assert.equal((await attempt('someone-else')).statusCode, 401);
    } finally {
        user.mock.restore();
    }
});