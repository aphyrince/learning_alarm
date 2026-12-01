import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../dist/config/env.js';

test('AI Question API config provides safe development defaults', () => {
    assert.deepEqual(loadConfig({}), {
        NODE_ENV: 'development',
        HOST: '127.0.0.1',
        PORT: 3002,
        LOG_LEVEL: 'info',
    });
});

test('AI Question API config rejects invalid values without echoing them', () => {
    assert.throws(
        () => loadConfig({ PORT: 'not-a-port', OPENAI_API_KEY: 'do-not-echo-this' }),
        (error) => {
            assert.match(error.message, /PORT/);
            assert.doesNotMatch(error.message, /do-not-echo-this/);
            return true;
        },
    );
});

test('AI Question API requires a server-to-server token in production', () => {
    assert.throws(
        () => loadConfig({ NODE_ENV: 'production' }),
        /AI_SERVICE_TOKEN/,
    );
    assert.throws(
        () => loadConfig({ AI_SERVICE_TOKEN: 'short' }),
        /AI_SERVICE_TOKEN/,
    );
    assert.doesNotThrow(() =>
        loadConfig({ NODE_ENV: 'production', AI_SERVICE_TOKEN: 's'.repeat(48) }),
    );
});
