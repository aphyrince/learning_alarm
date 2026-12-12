import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { buildApp } from '../dist/application.js';
import { createAuthService } from '../dist/modules/auth/service.js';
import { createMockSocialProvider } from '../dist/modules/auth/social-provider.js';
import { createSocialService } from '../dist/modules/auth/social-service.js';

test('social login consumes a bound challenge and issues an ordinary bearer session', async (t) => {
    const challenges = new Map();
    const sessions = new Map();
    const linked = [];
    const user = { id: randomUUID(), name: 'Social user', createdAt: new Date() };
    const repository = {
        async createChallenge(input) {
            const id = randomUUID();
            challenges.set(id, { ...input, consumed: false });
            return id;
        },
        async consumeChallenge(input) {
            const row = challenges.get(input.id);
            if (!row || row.consumed || row.expiresAt <= input.now ||
                row.provider !== input.provider || row.purpose !== input.purpose ||
                row.userId !== input.userId || row.proofHash !== input.proofHash ||
                row.challengeHash !== input.challengeHash) return false;
            row.consumed = true;
            return true;
        },
        async findOrCreateUser() { return user; },
        async listAccounts() { return linked.map(({ provider }) => ({ provider, createdAt: new Date() })); },
        async linkAccount(userId, identity) { linked.push({ userId, provider: identity.provider }); },
        async unlinkAccount() {},
    };
    const authRepository = {
        async consumeRateLimit() { return true; },
        async createSession(userId, tokenHash, expiresAt) { sessions.set(tokenHash, { userId, expiresAt }); },
        async findActiveSession(tokenHash, now) {
            const session = sessions.get(tokenHash);
            return session && session.expiresAt > now ? { userId: session.userId, role: 'user' } : null;
        },
        async revokeSession(tokenHash) { return sessions.delete(tokenHash); },
    };
    const authService = createAuthService(authRepository);
    const mock = createMockSocialProvider('test', new Map([
        ['known-token', { provider: 'apple', providerAccountId: 'apple-id', emailVerified: false }],
        ['google-token', { provider: 'google', providerAccountId: 'google-id', emailVerified: true }],
        ['naver-code', { provider: 'naver', providerAccountId: 'naver-id', emailVerified: false }],
    ]));
    const socialService = createSocialService({
        repository, authRepository, authService,
        providers: { apple: mock, google: mock, naver: mock },
    });
    const app = buildApp({
        logger: false,
        authService,
        socialService,
        userService: { async getById() { return user; }, async deleteAccount() {} },
    });
    t.after(() => app.close());

    const challenge = await app.inject({ method: 'POST', url: '/v1/auth/social/apple/challenge' });
    assert.equal(challenge.statusCode, 200);
    const details = challenge.json();
    const payload = {
        challengeId: details.challengeId, proof: details.proof,
        challenge: details.challenge, idToken: 'known-token',
    };
    const wrongProof = await app.inject({
        method: 'POST', url: '/v1/auth/social/apple', payload: { ...payload, proof: 'a'.repeat(43) },
    });
    assert.equal(wrongProof.statusCode, 401);
    const login = await app.inject({ method: 'POST', url: '/v1/auth/social/apple', payload });
    assert.equal(login.statusCode, 200);
    assert.equal(login.json().user.id, user.id);
    const profile = await app.inject({
        method: 'GET', url: '/v1/users/me',
        headers: { authorization: `Bearer ${login.json().token}` },
    });
    assert.equal(profile.statusCode, 200);
    const replay = await app.inject({ method: 'POST', url: '/v1/auth/social/apple', payload });
    assert.equal(replay.statusCode, 401);

    const naverChallenge = (await app.inject({ method: 'POST', url: '/v1/auth/social/naver/challenge' })).json();
    const naverPayload = {
        challengeId: naverChallenge.challengeId, proof: naverChallenge.proof,
        challenge: naverChallenge.challenge, code: 'naver-code',
    };
    const wrongState = await app.inject({
        method: 'POST', url: '/v1/auth/social/naver',
        payload: { ...naverPayload, challenge: 'b'.repeat(43) },
    });
    assert.equal(wrongState.statusCode, 401);
    const naverLogin = await app.inject({ method: 'POST', url: '/v1/auth/social/naver', payload: naverPayload });
    assert.equal(naverLogin.statusCode, 200);

    const authorization = { authorization: `Bearer ${login.json().token}` };
    const linkChallenge = await app.inject({
        method: 'POST', url: '/v1/users/me/accounts/google/challenge', headers: authorization,
    });
    assert.equal(linkChallenge.statusCode, 200);
    const linkDetails = linkChallenge.json();
    const linkPayload = {
        provider: 'google', challengeId: linkDetails.challengeId,
        proof: linkDetails.proof, challenge: linkDetails.challenge, idToken: 'google-token',
    };
    const wrongPurpose = await app.inject({
        method: 'POST', url: '/v1/auth/social/google', payload: {
            challengeId: linkDetails.challengeId, proof: linkDetails.proof,
            challenge: linkDetails.challenge, idToken: 'google-token',
        },
    });
    assert.equal(wrongPurpose.statusCode, 401);
    const link = await app.inject({
        method: 'POST', url: '/v1/users/me/accounts/link', headers: authorization, payload: linkPayload,
    });
    assert.equal(link.statusCode, 204);
    assert.deepEqual(linked, [{ userId: user.id, provider: 'google' }]);
    const linkReplay = await app.inject({
        method: 'POST', url: '/v1/users/me/accounts/link', headers: authorization, payload: linkPayload,
    });
    assert.equal(linkReplay.statusCode, 401);
    const logout = await app.inject({ method: 'POST', url: '/v1/auth/logout', headers: authorization });
    assert.equal(logout.statusCode, 204);
    const revoked = await app.inject({ method: 'GET', url: '/v1/users/me/accounts', headers: authorization });
    assert.equal(revoked.statusCode, 401);
});

test('Naver callback relay forwards only code, state and error to the fixed app scheme', async (t) => {
    const app = buildApp({
        logger: false,
        authService: createAuthService({}),
        socialService: { async challenge() {}, async login() {} },
        userService: { async getById() {}, async deleteAccount() {} },
    });
    t.after(() => app.close());
    const response = await app.inject({
        method: 'GET', url: '/v1/auth/social/naver/callback?code=abc&state=xyz&evil=https://x.test',
    });
    assert.equal(response.statusCode, 302);
    assert.equal(response.headers.location, 'learningalarmapp://naver-auth?code=abc&state=xyz');
    const denied = await app.inject({ method: 'GET', url: '/v1/auth/social/naver/callback?error=access_denied' });
    assert.equal(denied.headers.location, 'learningalarmapp://naver-auth?error=access_denied');
});
