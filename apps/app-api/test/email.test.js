import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { buildApp } from '../dist/application.js';
import { hashPassword, verifyPassword } from '../dist/lib/password.js';
import { createMockEmailProvider, createSmtpEmailProvider } from '../dist/modules/auth/email-provider.js';
import { createEmailService } from '../dist/modules/auth/email-service.js';

test('email verification and password reset use one-time hashed tokens', async (t) => {
    const user = {
        id: randomUUID(), email: 'user@example.com', emailVerifiedAt: null,
        passwordHash: await hashPassword('old password'),
    };
    const tokens = new Map();
    let revoked = false;
    const repository = {
        async findUser(userId) { return userId === user.id ? { ...user } : null; },
        async findVerifiedPasswordUserByEmail(email) {
            return email === user.email && user.emailVerifiedAt ? { ...user } : null;
        },
        async insertToken(input) { tokens.set(input.tokenHash, { ...input, consumed: false }); return true; },
        async consumeToken(input) {
            const token = tokens.get(input.tokenHash);
            if (!token || token.consumed || token.purpose !== input.purpose || token.expiresAt <= input.now) return false;
            token.consumed = true;
            if (input.purpose === 'verify') user.emailVerifiedAt = input.now;
            else { user.passwordHash = input.newPasswordHash; revoked = true; }
            return true;
        },
        async changePassword(userId, oldHash, newHash) {
            if (userId !== user.id || oldHash !== user.passwordHash) return false;
            user.passwordHash = newHash;
            revoked = true;
            return true;
        },
    };
    const provider = createMockEmailProvider('test');
    const service = createEmailService({
        repository, provider, authRepository: { async consumeRateLimit() { return true; } },
    });
    const app = buildApp({
        logger: false,
        authService: {
            async authenticate(token) {
                if (token !== 'valid-session') throw new Error('unexpected token');
                return { userId: user.id, role: 'user' };
            },
        },
        userService: { async getById() {}, async deleteAccount() {} },
        emailService: service,
    });
    t.after(() => app.close());
    const headers = { authorization: 'Bearer valid-session' };
    assert.equal((await app.inject({ method: 'POST', url: '/v1/auth/email/resend', headers })).statusCode, 204);
    const verifyToken = provider.messages[0].token;
    assert.ok(tokens.has(createHash('sha256').update(verifyToken).digest('hex')));
    assert.equal(tokens.has(verifyToken), false);
    assert.equal((await app.inject({
        method: 'POST', url: '/v1/auth/email/verify', payload: { token: verifyToken },
    })).statusCode, 204);
    assert.equal((await app.inject({
        method: 'POST', url: '/v1/auth/email/verify', payload: { token: verifyToken },
    })).statusCode, 400);

    assert.equal((await app.inject({
        method: 'POST', url: '/v1/auth/password/reset/request', payload: { email: 'unknown@example.com' },
    })).statusCode, 202);
    assert.equal(provider.messages.length, 1);
    assert.equal((await app.inject({
        method: 'POST', url: '/v1/auth/password/reset/request', payload: { email: user.email },
    })).statusCode, 202);
    const resetToken = provider.messages[1].token;
    assert.equal((await app.inject({
        method: 'POST', url: '/v1/auth/password/reset',
        payload: { token: resetToken, newPassword: 'new password' },
    })).statusCode, 204);
    assert.equal(await verifyPassword('new password', user.passwordHash), true);
    assert.equal(revoked, true);
    assert.equal((await app.inject({
        method: 'POST', url: '/v1/auth/password/reset',
        payload: { token: resetToken, newPassword: 'another password' },
    })).statusCode, 400);
    assert.equal((await app.inject({
        method: 'POST', url: '/v1/auth/password/change', headers,
        payload: { oldPassword: 'wrong password', newPassword: 'changed password' },
    })).statusCode, 400);
    revoked = false;
    assert.equal((await app.inject({
        method: 'POST', url: '/v1/auth/password/change', headers,
        payload: { oldPassword: 'new password', newPassword: 'changed password' },
    })).statusCode, 204);
    assert.equal(await verifyPassword('changed password', user.passwordHash), true);
    assert.equal(revoked, true);
});

test('password reset codes are bound to the email, single-use and attempt limited', async (t) => {
    const user = {
        id: randomUUID(), email: 'user@example.com', emailVerifiedAt: new Date(),
        passwordHash: await hashPassword('old password'),
    };
    const { service, provider, clock } = codeFixture({
        repository: resetRepository(user),
    });
    const app = buildApp({
        logger: false,
        authService: { async authenticate() { return { userId: user.id, role: 'user' }; } },
        userService: { async getById() {}, async deleteAccount() {} },
        emailService: service,
    });
    t.after(() => app.close());
    const request = (email) => app.inject({
        method: 'POST', url: '/v1/auth/password/reset/request', payload: { email },
    });
    const confirm = (email, code, newPassword = 'new password') => app.inject({
        method: 'POST', url: '/v1/auth/password/reset/verify-code', payload: { email, code, newPassword },
    });

    assert.equal((await request(user.email)).statusCode, 202);
    const { code, purpose } = provider.messages[0];
    assert.equal(purpose, 'reset');
    assert.match(code, /^\d{6}$/);
    assert.equal((await confirm('other@example.com', code)).statusCode, 400);
    assert.equal((await confirm(user.email, code, 'short')).statusCode, 400);
    assert.equal(await verifyPassword('old password', user.passwordHash), true);
    assert.equal((await confirm('USER@example.com', code)).statusCode, 204);
    assert.equal(await verifyPassword('new password', user.passwordHash), true);
    assert.equal((await confirm(user.email, code, 'another password')).statusCode, 400);

    await request(user.email);
    clock.value = new Date(clock.value.getTime() + 10 * 60 * 1000 + 1000);
    assert.equal((await confirm(user.email, provider.messages[1].code)).statusCode, 400);
    await confirm(user.email, '000000');
    await confirm(user.email, '000000');
    assert.equal((await confirm(user.email, '000000')).statusCode, 429);
    assert.equal(await verifyPassword('new password', user.passwordHash), true);
});

function resetRepository(user) {
    const tokens = new Map();
    return {
        async findVerifiedPasswordUserByEmail(email) { return email === user.email ? { ...user } : null; },
        async insertToken(input) { tokens.set(input.tokenHash, { ...input, consumed: false }); return true; },
        async consumeToken(input) {
            const token = tokens.get(input.tokenHash);
            if (!token || token.consumed || token.purpose !== input.purpose || token.expiresAt <= input.now) return false;
            token.consumed = true;
            user.passwordHash = input.newPasswordHash;
            return true;
        },
    };
}

test('mock email provider is forbidden in production', () => {
    assert.throws(() => createMockEmailProvider('production'), /production/);
});

function codeFixture(overrides = {}) {
    const user = { id: randomUUID(), email: 'user@example.com', emailVerifiedAt: null, passwordHash: null };
    const tokens = new Map();
    const limits = new Map();
    const repository = {
        async findUser(userId) { return userId === user.id ? { ...user } : null; },
        async insertToken(input) {
            if (tokens.has(input.tokenHash)) throw new Error('duplicate');
            tokens.set(input.tokenHash, { ...input, consumed: false });
            return true;
        },
        async consumeToken(input) {
            const token = tokens.get(input.tokenHash);
            if (!token || token.consumed || token.purpose !== input.purpose || token.expiresAt <= input.now) return false;
            token.consumed = true;
            user.emailVerifiedAt = input.now;
            return true;
        },
    };
    const authRepository = {
        async consumeRateLimit(key, limit) {
            const count = (limits.get(key) ?? 0) + 1;
            limits.set(key, count);
            return count <= limit;
        },
    };
    const provider = createMockEmailProvider('test');
    const clock = { value: new Date('2026-01-01T00:00:00Z') };
    const service = createEmailService({
        repository, authRepository, provider, now: () => clock.value, ...overrides,
    });
    return { user, tokens, provider, service, clock };
}

test('email verification codes are six digits, user-bound, single-use and attempt limited', async () => {
    const { user, provider, service, tokens } = codeFixture();
    await service.resend(user.id, '127.0.0.1');
    const code = provider.messages[0].code;
    assert.match(code, /^\d{6}$/);
    for (const stored of tokens.values()) assert.ok(!JSON.stringify(stored).includes(code));
    await assert.rejects(service.resend(user.id, '127.0.0.1'), { code: 'RESEND_COOLDOWN' });
    assert.equal(provider.messages.length, 1);

    const wrong = code === '000000' ? '000001' : '000000';
    await assert.rejects(service.verifyCode(user.id, wrong, '127.0.0.1'), { code: 'INVALID_EMAIL_CODE' });
    assert.equal((await service.status(user.id)).verified, false);
    await service.verifyCode(user.id, code, '127.0.0.1');
    assert.equal((await service.status(user.id)).verified, true);
    await assert.rejects(service.verifyCode(user.id, code, '127.0.0.1'), { code: 'INVALID_EMAIL_CODE' });
    await assert.rejects(
        service.verifyCode(randomUUID(), code, '127.0.0.1'), { code: 'INVALID_EMAIL_CODE' },
    );
});

test('email verification codes expire and lock out after repeated wrong attempts', async () => {
    const { user, provider, service, clock } = codeFixture();
    await service.resend(user.id, '127.0.0.1');
    const code = provider.messages[0].code;
    clock.value = new Date(clock.value.getTime() + 10 * 60 * 1000 + 1000);
    await assert.rejects(service.verifyCode(user.id, code, '127.0.0.1'), { code: 'INVALID_EMAIL_CODE' });

    const locked = codeFixture();
    for (let attempt = 0; attempt < 5; attempt += 1) {
        await assert.rejects(locked.service.verifyCode(locked.user.id, '123456', '127.0.0.1'), { code: 'INVALID_EMAIL_CODE' });
    }
    await assert.rejects(
        locked.service.verifyCode(locked.user.id, '123456', '127.0.0.1'), { code: 'TOO_MANY_CODE_ATTEMPTS' },
    );
});

test('signup creates a user only after the email code is verified', async (t) => {
    const pending = new Map();
    const users = new Map();
    const authRepository = {
        async consumeRateLimit() { return true; },
        async createPendingSignup(input) { pending.set(input.email, input); },
        async completePendingSignup(email, codeHash, now) {
            const signup = pending.get(email);
            if (!signup || signup.codeHash !== codeHash || signup.expiresAt <= now) return null;
            pending.delete(email);
            const user = {
                id: randomUUID(),
                name: signup.name,
                email,
                createdAt: now,
            };
            users.set(email, user);
            return user;
        },
    };
    const provider = createMockEmailProvider('test');
    const service = createEmailService({
        repository: {},
        authRepository,
        provider,
    });
    const app = buildApp({
        logger: false,
        authService: { async authenticate() { return { userId: randomUUID(), role: 'user' }; } },
        userService: { async getById() {}, async deleteAccount() {} },
        emailService: service,
    });
    t.after(() => app.close());

    const start = await app.inject({
        method: 'POST',
        url: '/v1/auth/signup',
        payload: { name: 'new-user', email: 'NEW@example.com', password: 'long enough password' },
    });
    assert.equal(start.statusCode, 202);
    assert.deepEqual(start.json(), { email: 'new@example.com' });
    assert.equal(users.size, 0);

    const code = provider.messages[0].code;
    const invalid = await app.inject({
        method: 'POST',
        url: '/v1/auth/signup/verify-code',
        payload: { email: 'new@example.com', code: '000000' === code ? '000001' : '000000' },
    });
    assert.equal(invalid.statusCode, 400);
    assert.equal(users.size, 0);

    const verified = await app.inject({
        method: 'POST',
        url: '/v1/auth/signup/verify-code',
        payload: { email: 'new@example.com', code },
    });
    assert.equal(verified.statusCode, 204);
    assert.equal(users.size, 1);
    await assert.rejects(service.completeSignup('new@example.com', code, '127.0.0.1'), {
        code: 'INVALID_EMAIL_CODE',
    });
});

test('email code routes require a session, validate the code and report delivery availability', async (t) => {
    const { user, service } = codeFixture();
    const noDelivery = createEmailService({
        repository: { async findUser() { return { ...user }; } },
        authRepository: { async consumeRateLimit() { return true; } },
    });
    assert.deepEqual(await noDelivery.status(user.id), {
        email: user.email, verified: false, deliveryAvailable: false,
    });
    await assert.rejects(noDelivery.resend(user.id, '127.0.0.1'), { code: 'EMAIL_DELIVERY_UNAVAILABLE' });

    const app = buildApp({
        logger: false,
        authService: { async authenticate() { return { userId: user.id, role: 'user' }; } },
        userService: { async getById() {}, async deleteAccount() {} },
        emailService: service,
    });
    t.after(() => app.close());
    const headers = { authorization: 'Bearer valid-session' };
    assert.equal((await app.inject({
        method: 'POST', url: '/v1/auth/email/verify-code', payload: { code: '123456' },
    })).statusCode, 401);
    assert.equal((await app.inject({
        method: 'POST', url: '/v1/auth/email/verify-code', headers, payload: { code: '12345' },
    })).statusCode, 400);
    assert.equal((await app.inject({
        method: 'POST', url: '/v1/auth/email/verify-code', headers, payload: { code: '123456' },
    })).statusCode, 400);
    const status = await app.inject({ method: 'GET', url: '/v1/auth/email/status', headers });
    assert.equal(status.statusCode, 200);
    assert.deepEqual(status.json(), { email: user.email, verified: false, deliveryAvailable: true });
});

test('SMTP email provider sends the rendered message and rejects provider failures', async () => {
    const calls = [];
    const provider = createSmtpEmailProvider({
        host: 'smtp.example.com', port: 465, user: 'user@example.com', password: 'app-password',
        from: 'App <noreply@example.com>',
        sendMail: async (mail) => {
            calls.push(mail);
            if (calls.length > 1) throw new Error('rejected');
        },
    });
    await provider.send({ to: 'a@example.com', purpose: 'verify', token: 't', code: '123456' });
    assert.equal(calls[0].to, 'a@example.com');
    assert.equal(calls[0].from, 'App <noreply@example.com>');
    assert.match(calls[0].text, /123456/);
    await assert.rejects(provider.send({ to: 'a@example.com', purpose: 'reset', token: 't' }));
    assert.throws(() => createSmtpEmailProvider({ host: 'h', port: 465, user: 'u', password: ' ', from: 'x@example.com' }));
});
