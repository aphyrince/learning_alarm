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
        OPENAI_MODEL: 'gpt-6-luna',
        ANTHROPIC_MODEL: 'claude-haiku-4-5-20251001',
        GEMINI_MODEL: 'gemini-3.1-flash-lite',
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

test('explicit model settings override defaults', () => {
    const config = loadConfig({
        OPENAI_MODEL: 'custom-openai',
        ANTHROPIC_MODEL: 'custom-anthropic',
        GEMINI_MODEL: 'custom-gemini',
    });
    assert.equal(config.OPENAI_MODEL, 'custom-openai');
    assert.equal(config.ANTHROPIC_MODEL, 'custom-anthropic');
    assert.equal(config.GEMINI_MODEL, 'custom-gemini');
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
