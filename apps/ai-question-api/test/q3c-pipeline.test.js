import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { createQ3cGenerationService } from '../../app-api/scripts/q3c-pipeline.js';
import { createSingleRequestTransport } from '../../app-api/scripts/q3c-safety.js';
import { estimateUsageCosts } from '../../app-api/scripts/q3c-cost.js';
import { createQ3bProviderGuard, readRequestByteLimits } from '../../integration-tests/q3b-provider-guard.js';
import { models } from '../../app-api/scripts/q3c-pipeline.js';

const request = {
    jobId: randomUUID(), requestId: randomUUID(),
    studyPrompt: 'English vocabulary', difficulty: '보통',
};
const question = {
    topic: 'English vocabulary', prompt: request.studyPrompt, question: 'Choose a synonym for brief.',
    selections: ['short', 'late', 'wide', 'tall'], answer: 'short',
    explanation: 'Brief means short.', difficulty: request.difficulty,
};
const pass = {
    correctness: 'pass', answerAlignment: 'pass', ambiguity: 'pass', difficultyFit: 'pass',
    explanationCorrectness: 'pass', verdict: 'pass', reasonCodes: [],
};
const keys = { openai: 'fake', anthropic: 'fake', gemini: 'fake' };

function fakeTransport(review = pass) {
    return async (url, init) => {
        assert.equal(init.redirect, 'error');
        const body = JSON.parse(init.body);
        if (String(url).includes('openai.com')) {
            assert.equal(body.max_completion_tokens, 1024);
            assert.equal(body.response_format.type, 'json_schema');
            assert.equal(body.reasoning_effort, 'none');
        } else if (String(url).includes('anthropic.com')) {
            assert.equal(body.max_tokens, 512);
        } else {
            assert.equal(body.generationConfig.maxOutputTokens, 512);
            assert.deepEqual(body.generationConfig.thinkingConfig, { thinkingLevel: 'minimal' });
        }
        const output = String(url).includes('openai.com')
            ? { choices: [{ message: { content: JSON.stringify(question) } }], usage: { prompt_tokens: 10, completion_tokens: 10 } }
            : String(url).includes('anthropic.com')
              ? { content: [{ type: 'text', text: JSON.stringify(review) }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } }
              : { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(pass) }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10, totalTokenCount: 20 } };
        return new Response(JSON.stringify(output), { status: 200 });
    };
}

test('actual Q-3C provider path uses three guarded calls and permits one job', async () => {
    const execution = createQ3cGenerationService(keys, fakeTransport());
    const result = await execution.service.generate(request);
    assert.deepEqual(result.question, question);
    assert.deepEqual(execution.guard.calls, { openai: 1, anthropic: 1, gemini: 1 });
    assert.equal(execution.reviews.anthropic.verdict, 'pass');
    assert.equal(execution.reviews.gemini.verdict, 'pass');
    assert.throws(() => execution.service.generate(request), /one generation job/);
    const exposed = execution.guard.calls;
    exposed.openai = 0;
    assert.equal(execution.guard.calls.openai, 1);
});

test('per-provider byte limits reject oversized requests before transport and validate settings', async () => {
    const config = readRequestByteLimits({
        Q3C_OPENAI_MAX_REQUEST_BYTES: '64',
        Q3C_ANTHROPIC_MAX_REQUEST_BYTES: 'bad',
        Q3C_GEMINI_MAX_REQUEST_BYTES: '16385',
    });
    assert.deepEqual(config.limits, { openai: 64, anthropic: 8192, gemini: 8192 });
    assert.equal(config.warnings.length, 2);
    let wireCalls = 0;
    const guard = createQ3bProviderGuard(async () => { wireCalls += 1; }, { openai: 64, anthropic: 64, gemini: 64 });
    const targets = {
        openai: 'https://api.openai.com/v1/chat/completions',
        anthropic: 'https://api.anthropic.com/v1/messages',
        gemini: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent',
    };
    const attempts = Object.entries(targets).map(([name, url]) =>
        guard.fetchFor(name)(url, { method: 'POST', body: JSON.stringify({ text: 'é'.repeat(40) }) }));
    const results = await Promise.allSettled(attempts);
    assert.ok(results.every((result) => result.status === 'rejected'));
    assert.equal(wireCalls, 0);
    assert.deepEqual(guard.calls, { openai: 0, anthropic: 0, gemini: 0 });
});

test('usage costs remain unknown when a requested provider did not report usage', () => {
    const diagnostics = [
        { type: 'provider_response', provider: 'openai', inputTokens: 1000, outputTokens: 100 },
        { type: 'provider_response', provider: 'gemini', inputTokens: 2000, outputTokens: 200, thinkingTokens: 30 },
    ];
    const result = estimateUsageCosts({ openai: 1, anthropic: 1, gemini: 1 }, diagnostics, models);
    assert.equal(result.providers.openai.estimatedUsd, 0.00015);
    assert.equal(result.providers.anthropic.status, 'unknown');
    assert.equal(result.providers.anthropic.estimatedUsd, null);
    assert.equal(result.providers.gemini.thinkingTokens, 30);
    assert.equal(result.providers.gemini.estimatedUsd, 0.0008);
    assert.equal(result.estimatedJobUsd, null);
    assert.equal(result.actualBilledUsd, null);
    const unknownModel = estimateUsageCosts(
        { openai: 1, anthropic: 0, gemini: 0 }, diagnostics,
        { ...models, openai: 'unpriced-model' },
    );
    assert.equal(unknownModel.providers.openai.status, 'unknown');
    assert.equal(unknownModel.estimatedJobUsd, null);
});

test('actual Q-3C path does not retry timed-out requests or regenerate rejected candidates', async () => {
    const timeout = createQ3cGenerationService(keys, async () => { throw new TypeError('timeout'); });
    await assert.rejects(timeout.service.generate(request));
    assert.deepEqual(timeout.guard.calls, { openai: 1, anthropic: 0, gemini: 0 });

    const rejected = createQ3cGenerationService(keys, fakeTransport({ ...pass, correctness: 'uncertain', verdict: 'fail' }));
    await assert.rejects(rejected.service.generate(request));
    assert.deepEqual(rejected.guard.calls, { openai: 1, anthropic: 1, gemini: 1 });
});

test('a rejected generated question retains its reported usage', async () => {
    const execution = createQ3cGenerationService(keys, async () => new Response(JSON.stringify({
        choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({
            ...question, selections: [...question.selections, 'extra'],
        }) } }],
        usage: { prompt_tokens: 11, completion_tokens: 12 },
    }), { status: 200 }));
    await assert.rejects(execution.service.generate(request));
    assert.deepEqual(execution.guard.calls, { openai: 1, anthropic: 0, gemini: 0 });
    const cost = estimateUsageCosts(execution.guard.calls, execution.diagnostics, models);
    assert.equal(cost.providers.openai.inputTokens, 11);
    assert.equal(cost.providers.openai.outputTokens, 12);
});

test('usage from a malformed provider response remains available without exposing its body', async () => {
    const execution = createQ3cGenerationService(keys, async () => new Response(JSON.stringify({
        choices: 'invalid-shape', usage: { prompt_tokens: 17, completion_tokens: 9 },
        private: 'do-not-log',
    }), { status: 200 }));
    await assert.rejects(execution.service.generate(request));
    const cost = estimateUsageCosts(
        execution.guard.calls, [...execution.diagnostics, ...execution.guard.observations], models,
    );
    assert.equal(cost.providers.openai.inputTokens, 17);
    assert.equal(cost.providers.openai.outputTokens, 9);
    assert.doesNotMatch(JSON.stringify(execution.guard.observations), /do-not-log/);
});

test('guard limits the actual single-request transport boundary, including parallel reviews', async () => {
    let wireCalls = 0;
    const transport = createSingleRequestTransport((url, options, callback) => {
        wireCalls += 1;
        assert.equal(options.agent, false);
        const request = new EventEmitter();
        request.end = async (body) => {
            const fakeResponse = await fakeTransport()(url, { body, redirect: 'error' });
            const response = new PassThrough();
            response.statusCode = fakeResponse.status;
            response.headers = {};
            callback(response);
            response.end(await fakeResponse.text());
        };
        return request;
    });
    const execution = createQ3cGenerationService(keys, transport);
    await execution.service.generate(request);
    assert.equal(wireCalls, 3);
    await assert.rejects(execution.guard.fetchFor('openai')(
        'https://api.openai.com/v1/chat/completions',
        { method: 'POST', body: JSON.stringify({ model: 'gpt-6-luna', max_completion_tokens: 1024, reasoning_effort: 'none' }) },
    ));
    assert.equal(wireCalls, 3);
});

test('standard mock service remains reusable without the test-only job guard', async () => {
    const { loadConfig } = await import('../dist/config/env.js');
    const { createQuestionGenerationService } = await import('../dist/modules/generation/create-service.js');
    const service = createQuestionGenerationService(loadConfig({ AI_PROVIDER_MODE: 'mock' }));
    await service.generate(request);
    await service.generate(request);
});
