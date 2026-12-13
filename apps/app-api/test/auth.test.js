import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { buildApp } from '../dist/application.js';
import { HttpError } from '../dist/lib/http-error.js';
import { verifyPassword } from '../dist/lib/password.js';
import { createAuthService } from '../dist/modules/auth/service.js';
import { createUserService } from '../dist/modules/users/service.js';

function createMemoryAuthRepository() {
    const users = new Map();
    const sessions = new Map();
    const attempts = new Map();

    return {
        users,
        sessions,
        async consumeRateLimit(key, limit) {
            const count = (attempts.get(key) ?? 0) + 1;
            attempts.set(key, count);
            return count <= limit;
        },
        async createUser(input) {
            if (users.has(input.normalizedName)) {
                throw new HttpError(409, 'ACCOUNT_EXISTS', 'An account with these details already exists.');
            }
            const user = {
                id: randomUUID(),
                name: input.name,
                ...(input.email ? { email: input.email } : {}),
                createdAt: new Date('2026-01-01T00:00:00.000Z'),
                passwordHash: input.passwordHash,
            };
            users.set(input.normalizedName, user);
            return {
                id: user.id,
                name: user.name,
                ...(user.email ? { email: user.email } : {}),
                createdAt: user.createdAt,
            };
        },
        async findUserForLogin(email) {
            return [...users.values()].find((user) => user.email?.toLowerCase() === email) ?? null;
        },
        async createSession(userId, tokenHash, expiresAt) {
            sessions.set(tokenHash, { userId, expiresAt, revokedAt: null });
        },
        async revokeSession(tokenHash, now) {
            const session = sessions.get(tokenHash);
            if (!session || session.revokedAt || session.expiresAt <= now) return false;
            session.revokedAt = now;
            return true;
        },
        async findActiveSession(tokenHash, now) {
            const session = sessions.get(tokenHash);
            if (!session || session.revokedAt || session.expiresAt <= now) return null;
            const user = [...users.values()].find((candidate) => candidate.id === session.userId);
            return user ? { userId: user.id, role: 'user' } : null;
        },
    };
}

test('signup stores a salted password hash and login issues only hashed session tokens', async () => {
    const repository = createMemoryAuthRepository();
    const service = createAuthService(repository);

    const user = await service.signup(
        { name: '  StudyUser ', password: 'a secure password', email: 'user@example.com' },
        '127.0.0.1',
    );
    const saved = repository.users.get('studyuser');

    assert.equal(user.name, 'StudyUser');
    assert.equal(user.email, 'user@example.com');
    assert.equal(saved.passwordHash.includes('a secure password'), false);
    assert.equal(await verifyPassword('a secure password', saved.passwordHash), true);

    const result = await service.login(
        { email: '  USER@EXAMPLE.COM ', password: 'a secure password' },
        '127.0.0.1',
    );
    const tokenHash = createHash('sha256').update(result.token).digest('hex');

    assert.equal(result.user.id, user.id);
    assert.equal(repository.sessions.has(tokenHash), true);
    assert.notEqual(tokenHash, result.token);
    assert.equal(result.expiresAt.getTime() - Date.now() <= 7 * 24 * 60 * 60 * 1000, true);
});

test('a social-only account cannot log in with a password', async () => {
    const repository = createMemoryAuthRepository();
    const service = createAuthService(repository);
    await service.signup({ name: 'social-only', email: 'social@example.com', password: 'a secure password' }, 'signup-ip');
    repository.users.get('social-only').passwordHash = null;

    await assert.rejects(
        service.login({ email: 'social@example.com', password: 'a secure password' }, 'login-ip'),
        (error) => error.statusCode === 401 && error.code === 'INVALID_CREDENTIALS',
    );
});

test('shared session issuance creates a normal revocable bearer session', async () => {
    const repository = createMemoryAuthRepository();
    const service = createAuthService(repository);
    const user = await service.signup({ name: 'session-user', email: 'session@example.com', password: 'a secure password' }, 'signup-ip');
    const session = await service.issueSession(user);
    assert.equal((await service.authenticate(session.token)).userId, user.id);
    await service.logout(session.token);
    await assert.rejects(service.authenticate(session.token), (error) => error.statusCode === 401);
});

test('login failures are indistinguishable and login attempts are rate limited', async () => {
    const repository = createMemoryAuthRepository();
    const service = createAuthService(repository);
    await service.signup({ name: 'known', email: 'known@example.com', password: 'correct password' }, 'signup-ip');

    const wrongPassword = await service
        .login({ email: 'known@example.com', password: 'wrong password' }, 'login-ip')
        .catch((error) => error);
    const unknownUser = await service
        .login({ email: 'unknown@example.com', password: 'wrong password' }, 'login-ip-2')
        .catch((error) => error);

    assert.equal(wrongPassword.statusCode, 401);
    assert.equal(unknownUser.statusCode, 401);
    assert.equal(wrongPassword.message, unknownUser.message);

    for (let attempt = 0; attempt < 5; attempt++) {
        await service
            .login({ email: 'known@example.com', password: 'wrong password' }, 'throttled-ip')
            .catch(() => undefined);
    }
    await assert.rejects(
        service.login({ email: 'known@example.com', password: 'wrong password' }, 'throttled-ip'),
        (error) => error.statusCode === 429,
    );
});

test('auth routes preserve legacy paths and protect user-owned endpoints', async (t) => {
    const repository = createMemoryAuthRepository();
    const authService = createAuthService(repository);
    const userService = createUserService({
        async getById(userId) {
            const user = [...repository.users.values()].find((candidate) => candidate.id === userId);
            if (!user) return null;
            return {
                id: user.id,
                name: user.name,
                ...(user.email ? { email: user.email } : {}),
                createdAt: user.createdAt,
            };
        },
        async anonymize(userId) {
            const user = [...repository.users.values()].find((candidate) => candidate.id === userId);
            if (!user) return false;
            repository.users.delete([...repository.users.entries()].find(([, value]) => value.id === userId)[0]);
            return true;
        },
    });
    const app = buildApp({
        logger: false,
        databaseCheck: async () => {},
        authService,
        userService,
    });
    t.after(() => app.close());

    const signup = await app.inject({
        method: 'POST',
        url: '/auth/signup',
        payload: { name: 'api-user', email: 'api@example.com', password: 'long enough password' },
    });
    assert.equal(signup.statusCode, 503);
    assert.equal(repository.users.size, 0);

    const missingEmail = await app.inject({
        method: 'POST',
        url: '/v1/auth/signup',
        payload: { name: 'no-email', password: 'long enough password' },
    });
    assert.equal(missingEmail.statusCode, 400);
    const nameLogin = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { name: 'api-user', password: 'long enough password' },
    });
    assert.equal(nameLogin.statusCode, 400);

    await authService.signup({
        name: 'api-user',
        email: 'api@example.com',
        password: 'long enough password',
    }, 'test-setup');
    const login = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        payload: { email: 'API@example.com', password: 'long enough password' },
    });
    assert.equal(login.statusCode, 200);
    const token = login.json().token;
    const userId = login.json().user.id;

    const unauthorized = await app.inject({ method: 'GET', url: `/users/${userId}` });
    assert.equal(unauthorized.statusCode, 401);

    const ownProfile = await app.inject({
        method: 'GET',
        url: `/users/${userId}`,
        headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(ownProfile.statusCode, 200);
    assert.equal(ownProfile.json().id, userId);

    const otherProfile = await app.inject({
        method: 'GET',
        url: `/v1/users/${randomUUID()}`,
        headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(otherProfile.statusCode, 404);

    const logout = await app.inject({
        method: 'POST',
        url: '/auth/logout',
        headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(logout.statusCode, 204);
    const expiredSession = await app.inject({
        method: 'GET',
        url: '/v1/users/me',
        headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(expiredSession.statusCode, 401);
});
