import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createGoogleProvider } from '../dist/modules/auth/google-provider.js';

test('Google verifies token and uses subject rather than email as account ID', async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const key = { ...(await exportJWK(publicKey)), kid: 'google-key', alg: 'RS256' };
    const provider = createGoogleProvider(['test.google.client'], createLocalJWKSet({ keys: [key] }));
    async function token(overrides = {}) {
        return new SignJWT({
            sub: 'google-subject',
            nonce: 'one-time-nonce',
            email: 'google@example.com',
            email_verified: true,
            ...overrides.claims,
        })
            .setProtectedHeader({ alg: 'RS256', kid: 'google-key' })
            .setIssuer(overrides.issuer ?? 'https://accounts.google.com')
            .setAudience(overrides.audience ?? 'test.google.client')
            .setExpirationTime(overrides.expires ?? '5m')
            .sign(privateKey);
    }
    const credential = { provider: 'google', idToken: await token(), nonce: 'one-time-nonce' };
    assert.deepEqual(await provider.verify(credential), {
        provider: 'google',
        providerAccountId: 'google-subject',
        email: 'google@example.com',
        emailVerified: true,
    });
    for (const idToken of [
        await token({ audience: 'other' }),
        await token({ issuer: 'https://invalid.example' }),
        await token({ expires: '1 second ago' }),
        await token({ claims: { nonce: 'other' } }),
        'not-a-token',
    ]) {
        await assert.rejects(provider.verify({ ...credential, idToken }), (error) => error.statusCode === 401);
    }
});
