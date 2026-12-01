import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { buildApp } from '../dist/app.js';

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
                return generatedQuestion;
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
});

test('generation endpoint fails closed when credentials or a valid provider result are missing', async (t) => {
    const app = buildApp({
        logger: false,
        generationService: {
            async generate() {
                return { ...generatedQuestion, answer: 'not-an-option' };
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
                return { ...generatedQuestion, answer: 'not-an-option' };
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
