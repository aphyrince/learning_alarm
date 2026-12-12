import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { buildApp } from '../dist/application.js';
import { loadConfig } from '../dist/config/env.js';
import { createQuestionGenerationService } from '../dist/modules/generation/create-service.js';

const serviceToken = 'a'.repeat(48);
const request = {
    jobId: randomUUID(),
    requestId: randomUUID(),
    studyPrompt: 'English vocabulary',
    difficulty: '보통',
};
const generatedQuestion = {
    topic: 'English',
    prompt: 'Vocabulary',
    question: 'Choose a synonym for brief.',
    selections: ['short', 'late', 'wide'],
    answer: 'short',
    explanation: 'Brief means short in duration or length.',
    difficulty: '보통',
};

test('generation endpoint authenticates the App API and validates provider output', async (t) => {
    const app = buildApp({
        logger: false,
        serviceToken,
        generationService: {
            async generate() {
                return {
                    question: generatedQuestion,
                    generationAttempts: 1,
                    providerUsage: [],
                };
            },
        },
    });
    t.after(() => app.close());

    const missingAuth = await app.inject({
        method: 'POST',
        url: '/internal/v1/questions/generate',
        payload: request,
    });
    assert.equal(missingAuth.statusCode, 401);

    const invalidAuth = await app.inject({
        method: 'POST',
        url: '/internal/v1/questions/generate',
        headers: { 'x-service-token': 'wrong-token' },
        payload: request,
    });
    assert.equal(invalidAuth.statusCode, 401);

    const invalidRequest = await app.inject({
        method: 'POST',
        url: '/internal/v1/questions/generate',
        headers: { 'x-service-token': serviceToken },
        payload: { ...request, difficulty: 'expert' },
    });
    assert.equal(invalidRequest.statusCode, 400);

    const generated = await app.inject({
        method: 'POST',
        url: '/internal/v1/questions/generate',
        headers: { 'x-service-token': serviceToken },
        payload: request,
    });
    assert.equal(generated.statusCode, 200);
    assert.equal(generated.json().jobId, request.jobId);
    assert.equal(generated.json().question.answer, 'short');
    assert.equal(generated.json().generationAttempts, 1);
});

test('generation endpoint fails closed when credentials or a valid provider result are missing', async (t) => {
    const app = buildApp({
        logger: false,
        generationService: {
            async generate() {
                return {
                    question: { ...generatedQuestion, answer: 'not-an-option' },
                    generationAttempts: 1,
                    providerUsage: [],
                };
            },
        },
    });
    t.after(() => app.close());

    const noServiceSecret = await app.inject({
        method: 'POST',
        url: '/internal/v1/questions/generate',
        headers: { 'x-service-token': serviceToken },
        payload: request,
    });
    assert.equal(noServiceSecret.statusCode, 503);

    const invalidOutputApp = buildApp({
        logger: false,
        serviceToken,
        generationService: {
            async generate() {
                return {
                    question: { ...generatedQuestion, answer: 'not-an-option' },
                    generationAttempts: 1,
                    providerUsage: [],
                };
            },
        },
    });
    t.after(() => invalidOutputApp.close());
    const invalidOutput = await invalidOutputApp.inject({
        method: 'POST',
        url: '/internal/v1/questions/generate',
        headers: { 'x-service-token': serviceToken },
        payload: request,
    });
    assert.equal(invalidOutput.statusCode, 502);
    assert.equal(invalidOutput.json().error.code, 'INVALID_GENERATED_QUESTION');
});

test('generation endpoint returns mock pipeline usage metadata without external API keys', async (t) => {
    const app = buildApp({
        logger: false,
        serviceToken,
        generationService: createQuestionGenerationService(loadConfig({ AI_PROVIDER_MODE: 'mock' })),
    });
    t.after(() => app.close());

    const response = await app.inject({
        method: 'POST',
        url: '/internal/v1/questions/generate',
        headers: { 'x-service-token': serviceToken },
        payload: request,
    });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().generationAttempts, 1);
    assert.equal(response.json().providerUsage.length, 3);
    assert.equal(response.json().question.prompt, request.studyPrompt);
});
