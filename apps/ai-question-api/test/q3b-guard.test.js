import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createQ3bProviderGuard } from '../../integration-tests/q3b-provider-guard.js';
import { QuestionGenerationPipeline } from '../dist/modules/generation/pipeline.js';
import { createOpenAIProvider } from '../dist/modules/providers/openai.js';
import { createAnthropicProvider } from '../dist/modules/providers/anthropic.js';
import { createGeminiProvider } from '../dist/modules/providers/gemini.js';

const request = {
    jobId: randomUUID(), requestId: randomUUID(),
    studyPrompt: 'English vocabulary', difficulty: '보통',
};
const question = {
    topic: 'English vocabulary', prompt: request.studyPrompt,
    question: 'Choose a synonym for brief.', selections: ['short', 'late', 'wide', 'tall'],
    answer: 'short', explanation: 'Brief means short.', difficulty: request.difficulty,
};
const review = {
    correctness: 'pass', answerAlignment: 'pass', ambiguity: 'pass',
    difficultyFit: 'pass', explanationCorrectness: 'pass', verdict: 'pass', reasonCodes: [],
};

function build(transport) {
    const guard = createQ3bProviderGuard(transport);
    const options = (name, model, maxOutputTokens) => ({
        apiKey: 'mock', model, maxOutputTokens, timeoutMs: 2000, fetchImpl: guard.fetchFor(name),
    });
    const generator = createOpenAIProvider(options('openai', 'gpt-6-luna', 1024));
    const validators = [
        createAnthropicProvider(options('anthropic', 'claude-haiku-4-5-20251001', 512)),
        createGeminiProvider({ ...options('gemini', 'gemini-3.1-flash-lite', 512), geminiThinkingLevel: 'minimal' }),
    ];
    const pipeline = new QuestionGenerationPipeline({
        generator, validators, maxJobTokens: 40000, maxConcurrentProviderCalls: 2,
        jobTimeoutMs: 5000, maxGenerationAttempts: 1, maxProviderAttempts: 1,
    });
    return { guard, pipeline, generator };
}

test('Q-3B guard allows only one exact-model request per provider', async () => {
    const { guard, pipeline, generator } = build(async (url, init) => {
        assert.equal(init.redirect, 'error');
        let body;
        if (String(url).includes('openai.com')) {
            body = { choices: [{ message: { content: JSON.stringify(question) } }], usage: { prompt_tokens: 10, completion_tokens: 10 } };
        } else if (String(url).includes('anthropic.com')) {
            body = { content: [{ type: 'text', text: JSON.stringify(review) }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } };
        } else {
            body = { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(review) }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10, totalTokenCount: 20 } };
        }
        return new Response(JSON.stringify(body), { status: 200 });
    });
    const result = await pipeline.generate(request);
    assert.equal(result.question.selections.length, 4);
    assert.deepEqual(guard.calls, { openai: 1, anthropic: 1, gemini: 1 });
    await assert.rejects(generator.generate(request));
    assert.deepEqual(guard.calls, { openai: 1, anthropic: 1, gemini: 1 });
});

test('Q-3B guard and single-attempt pipeline do not repeat HTTP errors', async () => {
    const { guard, pipeline } = build(async () => new Response('', { status: 429 }));
    await assert.rejects(pipeline.generate(request));
    assert.deepEqual(guard.calls, { openai: 1, anthropic: 0, gemini: 0 });
});

test('Q-3B guard rejects incorrect models, limits, and endpoints before transport', async () => {
    let transports = 0;
    const guard = createQ3bProviderGuard(async () => { transports += 1; return new Response(); });
    const fetch = guard.fetchFor('openai');
    const url = 'https://api.openai.com/v1/chat/completions';
    const body = (model, max_completion_tokens) => ({ method: 'POST', body: JSON.stringify({ model, max_completion_tokens, reasoning_effort: 'none' }) });
    await assert.rejects(fetch(url, body('other-model', 1024)));
    await assert.rejects(fetch(url, body('gpt-6-luna', 1025)));
    await assert.rejects(fetch('https://example.invalid', body('gpt-6-luna', 1024)));
    assert.equal(transports, 0);
    assert.deepEqual(guard.calls, { openai: 0, anthropic: 0, gemini: 0 });
});
