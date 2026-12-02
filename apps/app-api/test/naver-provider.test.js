import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createNaverProvider } from '../dist/modules/auth/naver-provider.js';

test('Naver exchanges a code and reads its verified profile without exposing access token', async () => {
    const requests = [];
    const provider = createNaverProvider({
        clientId: 'client',
        clientSecret: 'server-secret',
        fetch: async (url, init) => {
            requests.push({ url, init });
            if (requests.length === 1) {
                return Response.json({ access_token: 'access-token', token_type: 'bearer' });
            }
            return Response.json({ resultcode: '00', response: { id: 'naver-subject', email: 'user@example.com' } });
        },
    });
    const identity = await provider.verify({ provider: 'naver', code: 'code', state: 'state' });
    assert.equal(requests[0].url, 'https://nid.naver.com/oauth2.0/token');
    assert.equal(requests[0].init.body.get('state'), 'state');
    assert.equal(requests[0].init.body.get('client_secret'), 'server-secret');
    assert.equal(requests[1].init.headers.authorization, 'Bearer access-token');
    assert.deepEqual(identity, {
        provider: 'naver',
        providerAccountId: 'naver-subject',
        email: 'user@example.com',
        emailVerified: false,
    });
});

test('Naver fails closed on upstream errors and invalid responses', async () => {
    const unavailable = createNaverProvider({
        clientId: 'client',
        clientSecret: 'secret',
        fetch: async () => new Response('', { status: 503 }),
    });
    await assert.rejects(
        unavailable.verify({ provider: 'naver', code: 'code', state: 'state' }),
        (error) => error.statusCode === 503,
    );
    const invalid = createNaverProvider({
        clientId: 'client',
        clientSecret: 'secret',
        fetch: async () => Response.json({ error: 'invalid_grant' }),
    });
    await assert.rejects(
        invalid.verify({ provider: 'naver', code: 'code', state: 'state' }),
        (error) => error.statusCode === 401,
    );
});
