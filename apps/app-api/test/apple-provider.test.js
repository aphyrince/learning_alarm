import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createAppleProvider } from '../dist/modules/auth/apple-provider.js';

test('Apple verifies signature, issuer, audience, expiration and nonce', async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const publicJwk = { ...(await exportJWK(publicKey)), kid: 'test-key', alg: 'RS256' };
    const provider = createAppleProvider(['test.client'], createLocalJWKSet({ keys: [publicJwk] }));
    async function token(overrides = {}) {
        return new SignJWT({
            sub: 'apple-subject',
            nonce: 'one-time-nonce',
            email: 'relay@privaterelay.appleid.com',
            email_verified: 'true',
            ...overrides.claims,
        })
            .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
            .setIssuer(overrides.issuer ?? 'https://appleid.apple.com')
            .setAudience(overrides.audience ?? 'test.client')
            .setExpirationTime(overrides.expires ?? '5m')
            .sign(overrides.key ?? privateKey);
    }
    const credential = { provider: 'apple', idToken: await token(), nonce: 'one-time-nonce' };
    const identity = await provider.verify(credential);
    assert.equal(identity.providerAccountId, 'apple-subject');
    assert.equal(identity.email, 'relay@privaterelay.appleid.com');
    assert.equal(identity.emailVerified, true);

    for (const idToken of [
        await token({ audience: 'other.client' }),
        await token({ issuer: 'https://invalid.example' }),
        await token({ expires: '1 second ago' }),
        await token({ claims: { nonce: 'other' } }),
        'not-a-token',
    ]) {
        await assert.rejects(provider.verify({ ...credential, idToken }), (error) => error.statusCode === 401);
    }
    const otherKeys = await generateKeyPair('RS256');
    await assert.rejects(
        provider.verify({ ...credential, idToken: await token({ key: otherKeys.privateKey }) }),
        (error) => error.statusCode === 401,
    );
});
