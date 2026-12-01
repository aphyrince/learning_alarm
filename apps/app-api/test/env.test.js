import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../dist/config/env.js';

test('App API config provides safe development defaults', () => {
    assert.deepEqual(loadConfig({}), {
        NODE_ENV: 'development',
        HOST: '127.0.0.1',
        PORT: 3001,
        LOG_LEVEL: 'info',
    });
});

test('App API config rejects invalid values without echoing them', () => {
    assert.throws(
        () => loadConfig({ PORT: 'not-a-port', DATABASE_URL: 'do-not-echo-this' }),
        (error) => {
            assert.match(error.message, /PORT/);
            assert.doesNotMatch(error.message, /do-not-echo-this/);
            return true;
        },
    );
});
