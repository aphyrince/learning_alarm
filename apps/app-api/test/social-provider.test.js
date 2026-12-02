import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMockSocialProvider } from '../dist/modules/auth/social-provider.js';

test('mock social provider accepts only registered credentials for the correct provider', async () => {
    const identity = {
        provider: 'apple',
        providerAccountId: 'apple-subject',
        emailVerified: true,
    };
    const provider = createMockSocialProvider('test', new Map([['known-token', identity]]));
    assert.deepEqual(
        await provider.verify({ provider: 'apple', idToken: 'known-token', nonce: 'nonce' }),
        identity,
    );
    await assert.rejects(
        provider.verify({ provider: 'google', idToken: 'known-token', nonce: 'nonce' }),
        (error) => error.statusCode === 401,
    );
    await assert.rejects(
        provider.verify({ provider: 'apple', idToken: 'unknown', nonce: 'nonce' }),
        (error) => error.statusCode === 401,
    );
});

test('mock social provider cannot be created in production', () => {
    assert.throws(() => createMockSocialProvider('production', new Map()), /production/);
});
