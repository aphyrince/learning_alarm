import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { buildApp } from '../dist/app.js';
import { hashPassword, verifyPassword } from '../dist/lib/password.js';
import { createMockEmailProvider } from '../dist/modules/auth/email-provider.js';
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

test('mock email provider is forbidden in production', () => {
    assert.throws(() => createMockEmailProvider('production'), /production/);
});
