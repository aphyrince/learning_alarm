import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { HttpError } from '../dist/lib/http-error.js';
import { loadConfig } from '../dist/config/env.js';
import { createQuestionGenerationService } from '../dist/modules/generation/create-service.js';
import { QuestionGenerationPipeline } from '../dist/modules/generation/pipeline.js';
import { createMockProvider } from '../dist/modules/providers/mock.js';
import { ProviderError } from '../dist/modules/providers/provider.js';
import { validateQuestion, validateReview } from '../dist/modules/generation/output-validation.js';
import { userPrompt } from '../dist/modules/providers/prompt.js';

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
    onDiagnostic,
    maxGenerationAttempts,
    maxProviderAttempts,
}) {
    return new QuestionGenerationPipeline({
        generator,
        validators,
        maxJobTokens,
        maxConcurrentProviderCalls,
        jobTimeoutMs,
        onDiagnostic,
        maxGenerationAttempts,
        maxProviderAttempts,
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

test('pipeline returns only schema-valid questions after two passing reviews', async () => {
    const mock = createMockProvider();
    const result = await makePipeline({
        generator: mock,
        validators: [mock, mock],
    }).generate(request);

    assert.equal(result.question.prompt, request.studyPrompt);
    assert.equal(result.question.difficulty, request.difficulty);
    assert.ok(result.question.selections.includes(result.question.answer));
    assert.equal(result.generationAttempts, 1);
    assert.equal(result.providerUsage.filter((entry) => entry.role === 'validator').length, 2);
    assert.equal(result.providerUsage.reduce((sum, entry) => sum + entry.inputTokens + entry.outputTokens, 0), 0);
});

test('recent duplicates are regenerated before review within the existing attempt limit', async () => {
    let generated = 0;
    let reviewed = 0;
    const feedbackSeen = [];
    const generator = {
        ...makeValidator('openai'),
        async generate(_input, _signal, feedback) {
            feedbackSeen.push(feedback);
            generated += 1;
            return providerResult(generated === 1
                ? { ...question, question: 'Choose a synonym for brief!' }
                : { ...question, question: 'Choose an antonym for brief.' });
        },
    };
    const validators = ['anthropic', 'gemini'].map((name) => ({
        ...makeValidator(name),
        async complete() {
            reviewed += 1;
            return providerResult(review);
        },
    }));
    const result = await makePipeline({ generator, validators }).generate({
        ...request, excludedQuestions: [question.question],
    });
    assert.equal(result.generationAttempts, 2);
    assert.equal(reviewed, 2);
    assert.match(feedbackSeen[1][0], /duplicate_question/);
    assert.equal(result.question.question, 'Choose an antonym for brief.');
});

test('history comparisons do not send more than five questions to the model', () => {
    const excludedQuestions = Array.from({ length: 10 }, (_, i) => `Previous question ${i}?`);
    const prompt = JSON.parse(userPrompt({ ...request, excludedQuestions }));
    assert.deepEqual(prompt.excludedQuestions, excludedQuestions.slice(0, 5));
});

test('repeated duplicates fail without spending tokens on reviewers', async () => {
    let reviewed = 0;
    const generator = {
        ...makeValidator('openai'),
        async generate() { return providerResult(question); },
    };
    const validators = ['anthropic', 'gemini'].map((name) => ({
        ...makeValidator(name),
        async complete() { reviewed += 1; return providerResult(review); },
    }));
    await assert.rejects(makePipeline({ generator, validators }).generate({
        ...request, excludedQuestions: [question.question],
    }), { code: 'QUESTION_VALIDATION_FAILED' });
    assert.equal(reviewed, 0);
});

test('configured mock service executes the complete validation pipeline without API keys', async () => {
    const service = createQuestionGenerationService(loadConfig({ AI_PROVIDER_MODE: 'mock' }));
    const result = await service.generate(request);

    assert.equal(result.generationAttempts, 1);
    assert.equal(result.question.prompt, request.studyPrompt);
    assert.equal(result.providerUsage.length, 3);
});

test('pipeline rejects self-review and duplicate or missing reviewers', () => {
    const generator = makeValidator('openai');
    const anthropic = makeValidator('anthropic');
    const gemini = makeValidator('gemini');
    for (const validators of [[generator, anthropic], [anthropic, anthropic], [gemini]]) {
        assert.throws(() => makePipeline({ generator, validators }));
    }
    assert.doesNotThrow(() => makePipeline({ generator, validators: [anthropic, gemini] }));
});

test('single-attempt limits prevent retries and regeneration on errors or uncertain reviews', async () => {
    let generatorCalls = 0;
    let validatorCalls = 0;
    const generator = {
        ...makeValidator('openai'),
        async generate() {
            generatorCalls += 1;
            return providerResult(question);
        },
    };
    const validators = [
        {
            ...makeValidator('anthropic'),
            async complete() {
                validatorCalls += 1;
                return providerResult({ ...review, correctness: 'uncertain', verdict: 'fail' });
            },
        },
        {
            ...makeValidator('gemini'),
            async complete() {
                validatorCalls += 1;
                return providerResult(review);
            },
        },
    ];
    await assert.rejects(makePipeline({
        generator, validators, maxGenerationAttempts: 1, maxProviderAttempts: 1,
    }).generate(request), (error) => error.code === 'QUESTION_VALIDATION_FAILED');
    assert.equal(generatorCalls, 1);
    assert.equal(validatorCalls, 2);

    let calls = 0;
    const unavailable = {
        ...generator,
        async generate() {
            calls += 1;
            throw new ProviderError('openai', 'rate_limited', true, 429, 0);
        },
    };
    await assert.rejects(makePipeline({
        generator: unavailable, validators, maxGenerationAttempts: 1, maxProviderAttempts: 1,
    }).generate(request), (error) => error.code === 'PROVIDER_REQUEST_FAILED');
    assert.equal(calls, 1);
    assert.equal(validatorCalls, 2);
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
            validators: [makeValidator('anthropic'), makeValidator('gemini')],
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
            return providerResult(validationCount <= 2 ? failedReview : review);
        },
        async generate() {
            return providerResult(question);
        },
    });
    const validators = [validator('anthropic'), validator('gemini')];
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
            validators: [validator('anthropic'), validator('gemini')],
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
        validators: [makeValidator('anthropic'), makeValidator('gemini')],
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
            validators: [makeValidator('anthropic'), makeValidator('gemini')],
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
            validators: [malformedValidator, makeValidator('gemini')],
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
            validators: [makeValidator('anthropic'), makeValidator('gemini')],
            maxJobTokens: 1000,
        }).generate(request),
        (error) => error instanceof HttpError && error.code === 'TOKEN_BUDGET_EXCEEDED',
    );
});

test('question validation distinguishes JSON, schema, and semantic errors without returning content', () => {
    assert.equal(validateQuestion(JSON.stringify(question), request).success, true);
    assert.deepEqual(validateQuestion('{secret', request), {
        success: false, failure: { type: 'json_parse_error' },
    });
    const invalid = validateQuestion(JSON.stringify({ ...question, question: 42 }), request);
    assert.equal(invalid.failure.type, 'schema_validation_error');
    assert.deepEqual(invalid.failure.issues, [{ path: 'question', code: 'invalid_type' }]);
    assert.deepEqual(validateQuestion(JSON.stringify({ ...question, answer: 'missing' }), request).failure,
        { type: 'semantic_validation_error', reason: 'answer_not_in_selections' });
    assert.deepEqual(validateQuestion(JSON.stringify({ ...question, selections: ['short', 'short'] }), request).failure,
        { type: 'semantic_validation_error', reason: 'duplicate_selections' });
    assert.equal(validateReview('{').failure.type, 'json_parse_error');
    assert.equal(validateReview('{"verdict":"pass"}').failure.type, 'schema_validation_error');
});

test('pipeline reports sanitized validation failures before regenerating', async () => {
    const diagnostics = [];
    let calls = 0;
    const generator = {
        name: 'anthropic',
        async generate() {
            calls += 1;
            return calls === 1
                ? { content: '{"question":"private"}', usage: { inputTokens: 1, outputTokens: 1 } }
                : providerResult(question);
        },
        async complete() {
            return providerResult(review);
        },
    };
    const mock = createMockProvider();
    await makePipeline({
        generator,
        validators: [makeValidator('openai'), makeValidator('gemini')],
        onDiagnostic: (event) => diagnostics.push(event),
    }).generate(request);
    const failure = diagnostics.find((event) => event.type === 'validation_failure');
    assert.equal(failure.failure.type, 'schema_validation_error');
    assert.ok(failure.failure.issues.every((issue) => Object.keys(issue).sort().join(',') === 'code,path'));
    assert.doesNotMatch(JSON.stringify(diagnostics), /private/);
});
