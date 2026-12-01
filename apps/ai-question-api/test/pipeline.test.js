import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { HttpError } from '../dist/lib/http-error.js';
import { loadConfig } from '../dist/config/env.js';
import { createQuestionGenerationService } from '../dist/modules/generation/create-service.js';
import { QuestionGenerationPipeline } from '../dist/modules/generation/pipeline.js';
import { createMockProvider } from '../dist/modules/providers/mock.js';
import { ProviderError } from '../dist/modules/providers/provider.js';

const request = {
    jobId: randomUUID(),
    requestId: randomUUID(),
    studyPrompt: 'English vocabulary',
    difficulty: '보통',
};
const question = {
    topic: 'English vocabulary',
    prompt: request.studyPrompt,
    question: 'Choose a synonym for brief.',
    selections: ['short', 'late', 'wide'],
    answer: 'short',
    explanation: 'Brief means short in duration or length.',
    difficulty: request.difficulty,
};
const review = {
    correctness: 'pass',
    answerAlignment: 'pass',
    ambiguity: 'pass',
    difficultyFit: 'pass',
    explanationCorrectness: 'pass',
    verdict: 'pass',
    reasonCodes: [],
};
const failedReview = {
    ...review,
    ambiguity: 'fail',
    verdict: 'fail',
    reasonCodes: ['ambiguous'],
};

function providerResult(content, usage = { inputTokens: 10, outputTokens: 10 }) {
    return { content: JSON.stringify(content), usage };
}

function makePipeline({
    generator,
    validators,
    maxJobTokens = 40000,
    maxConcurrentProviderCalls = 6,
    jobTimeoutMs = 5000,
}) {
    return new QuestionGenerationPipeline({
        generator,
        validators,
        maxJobTokens,
        maxConcurrentProviderCalls,
        jobTimeoutMs,
    });
}

function makeValidator(name, evaluator = () => review) {
    return {
        name,
        async complete() {
            return providerResult(evaluator());
        },
        async generate() {
            return providerResult(question);
        },
    };
}

test('pipeline returns only schema-valid questions after three passing reviews', async () => {
    const mock = createMockProvider();
    const result = await makePipeline({
        generator: mock,
        validators: [mock, mock, mock],
    }).generate(request);

    assert.equal(result.question.prompt, request.studyPrompt);
    assert.equal(result.question.difficulty, request.difficulty);
    assert.ok(result.question.selections.includes(result.question.answer));
    assert.equal(result.generationAttempts, 1);
    assert.equal(result.providerUsage.filter((entry) => entry.role === 'validator').length, 3);
    assert.equal(result.providerUsage.reduce((sum, entry) => sum + entry.inputTokens + entry.outputTokens, 0), 0);
});

test('configured mock service executes the complete validation pipeline without API keys', async () => {
    const service = createQuestionGenerationService(loadConfig({ AI_PROVIDER_MODE: 'mock' }));
    const result = await service.generate(request);

    assert.equal(result.generationAttempts, 1);
    assert.equal(result.question.prompt, request.studyPrompt);
    assert.equal(result.providerUsage.length, 4);
});

test('pipeline regenerates malformed JSON or invalid question schema once', async () => {
    for (const invalidContent of [
        '{broken json',
        JSON.stringify({ ...question, answer: 'not-an-option' }),
    ]) {
        const feedbackSeen = [];
        let generationCount = 0;
        const generator = {
            name: 'openai',
            async generate(_input, _signal, feedback) {
                generationCount += 1;
                feedbackSeen.push(feedback);
                return generationCount === 1
                    ? { content: invalidContent, usage: { inputTokens: 1, outputTokens: 1 } }
                    : providerResult(question);
            },
            async complete() {
                return providerResult(review);
            },
        };
        const mock = createMockProvider();
        const result = await makePipeline({
            generator,
            validators: [mock, mock, mock],
        }).generate(request);

        assert.equal(result.generationAttempts, 2);
        assert.deepEqual(feedbackSeen, [[], ['invalid_question_or_request_mismatch']]);
    }
});

test('pipeline retries a question after validation failure and accepts a passing second round', async () => {
    let generationCount = 0;
    let validationCount = 0;
    const generator = {
        name: 'openai',
        async generate() {
            generationCount += 1;
            return providerResult(question);
        },
        async complete() {
            return providerResult(review);
        },
    };
    const validator = (name) => ({
        name,
        async complete() {
            validationCount += 1;
            return providerResult(validationCount <= 3 ? failedReview : review);
        },
        async generate() {
            return providerResult(question);
        },
    });
    const validators = [validator('openai'), validator('anthropic'), validator('gemini')];
    const result = await makePipeline({ generator, validators }).generate(request);

    assert.equal(result.generationAttempts, 2);
    assert.equal(generationCount, 2);
});

test('pipeline fails closed after repeated disagreement between independent validators', async () => {
    let generationCount = 0;
    const feedbackSeen = [];
    const generator = {
        name: 'openai',
        async generate(_input, _signal, feedback) {
            generationCount += 1;
            feedbackSeen.push(feedback);
            return providerResult(question);
        },
        async complete() {
            return providerResult(review);
        },
    };
    const validator = (name) => ({
        name,
        async complete() {
            return providerResult(name === 'anthropic' ? failedReview : review);
        },
        async generate() {
            return providerResult(question);
        },
    });

    await assert.rejects(
        makePipeline({
            generator,
            validators: [validator('openai'), validator('anthropic'), validator('gemini')],
        }).generate(request),
        (error) => error instanceof HttpError && error.code === 'QUESTION_VALIDATION_FAILED',
    );
    assert.equal(generationCount, 2);
    assert.deepEqual(feedbackSeen, [[], ['ambiguous']]);
});

test('pipeline stops after the regeneration limit when all validators reject both candidates', async () => {
    let generationCount = 0;
    const generator = {
        name: 'openai',
        async generate() {
            generationCount += 1;
            return providerResult(question);
        },
        async complete() {
            return providerResult(review);
        },
    };
    const rejectingValidator = (name) => makeValidator(name, () => failedReview);

    await assert.rejects(
        makePipeline({
            generator,
            validators: [
                rejectingValidator('openai'),
                rejectingValidator('anthropic'),
                rejectingValidator('gemini'),
            ],
        }).generate(request),
        (error) =>
            error instanceof HttpError &&
            error.statusCode === 422 &&
            error.code === 'QUESTION_VALIDATION_FAILED',
    );
    assert.equal(generationCount, 2);
});

test('pipeline retries a transient provider failure once', async () => {
    let calls = 0;
    const generator = {
        name: 'openai',
        async generate() {
            calls += 1;
            if (calls === 1) throw new ProviderError('openai', 'rate_limited', true, 429, 0);
            return providerResult(question);
        },
        async complete() {
            return providerResult(review);
        },
    };
    const mock = createMockProvider();
    const result = await makePipeline({
        generator,
        validators: [mock, mock, mock],
    }).generate(request);

    assert.equal(calls, 2);
    assert.equal(result.generationAttempts, 1);
});

test('pipeline aborts provider work when the overall deadline expires', async () => {
    const generator = {
        name: 'openai',
        generate(_input, signal) {
            return new Promise((_resolve, reject) => {
                signal.addEventListener('abort', () => reject(signal.reason), { once: true });
            });
        },
        async complete() {
            return providerResult(review);
        },
    };
    const mock = createMockProvider();

    await assert.rejects(
        makePipeline({
            generator,
            validators: [mock, mock, mock],
            jobTimeoutMs: 10,
        }).generate(request),
        (error) => error instanceof HttpError && error.statusCode === 504,
    );
});

test('pipeline fails closed when validator output is malformed or token budget is exceeded', async () => {
    const generator = {
        name: 'openai',
        async generate() {
            return providerResult(question);
        },
        async complete() {
            return providerResult(review);
        },
    };
    const malformedValidator = makeValidator('anthropic', () => ({ verdict: 'pass' }));
    await assert.rejects(
        makePipeline({
            generator,
            validators: [makeValidator('openai'), malformedValidator, makeValidator('gemini')],
        }).generate(request),
        (error) => error instanceof HttpError && error.code === 'INVALID_VALIDATION_RESULT',
    );

    const expensiveGenerator = {
        ...generator,
        async generate() {
            return providerResult(question, { inputTokens: 700, outputTokens: 400 });
        },
    };
    await assert.rejects(
        makePipeline({
            generator: expensiveGenerator,
            validators: [makeValidator('openai'), makeValidator('anthropic'), makeValidator('gemini')],
            maxJobTokens: 1000,
        }).generate(request),
        (error) => error instanceof HttpError && error.code === 'TOKEN_BUDGET_EXCEEDED',
    );
});
