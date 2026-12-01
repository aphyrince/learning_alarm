import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword, verifyPassword } from '../dist/lib/password.js';

test('password hashing uses a per-password salt and verifies only the original', async () => {
    const first = await hashPassword('correct horse battery staple');
    const second = await hashPassword('correct horse battery staple');

    assert.notEqual(first, second);
    assert.equal(await verifyPassword('correct horse battery staple', first), true);
    assert.equal(await verifyPassword('incorrect password', first), false);
    assert.equal(await verifyPassword('anything', 'malformed'), false);
});
