import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../dist/config/env.js';

test('AI Question API config provides safe development defaults', () => {
    assert.deepEqual(loadConfig({}), {
        NODE_ENV: 'development',
        HOST: '127.0.0.1',
        PORT: 3002,
        AI_PROVIDER_MODE: 'mock',
        QUESTION_GENERATOR_PROVIDER: 'openai',
        OPENAI_MODEL: 'gpt-4o-mini',
        ANTHROPIC_MODEL: 'claude-3-5-haiku-latest',
        GEMINI_MODEL: 'gemini-2.0-flash',
        AI_PROVIDER_TIMEOUT_MS: 20000,
        AI_PROVIDER_MAX_OUTPUT_TOKENS: 2000,
        AI_MAX_JOB_TOKENS: 40000,
        AI_MAX_CONCURRENT_PROVIDER_CALLS: 6,
        AI_JOB_TIMEOUT_MS: 100000,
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

test('AI Question API generation deadline cannot exceed its Vercel function maximum', () => {
    assert.throws(() => loadConfig({ AI_JOB_TIMEOUT_MS: '150001' }), /AI_JOB_TIMEOUT_MS/);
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
        loadConfig({
            NODE_ENV: 'production',
            AI_SERVICE_TOKEN: 's'.repeat(48),
            AI_PROVIDER_MODE: 'live',
            OPENAI_API_KEY: 'test-key',
            ANTHROPIC_API_KEY: 'test-key',
            GOOGLE_AI_API_KEY: 'test-key',
        }),
    );
    assert.throws(
        () =>
            loadConfig({
                NODE_ENV: 'production',
                AI_SERVICE_TOKEN: 's'.repeat(48),
                AI_PROVIDER_MODE: 'live',
                OPENAI_API_KEY: 'test-key',
            }),
        /OPENAI_API_KEY/,
    );
    assert.throws(
        () =>
            loadConfig({
                NODE_ENV: 'production',
                AI_SERVICE_TOKEN: 's'.repeat(48),
            }),
        /AI_PROVIDER_MODE|OPENAI_API_KEY/,
    );
});
