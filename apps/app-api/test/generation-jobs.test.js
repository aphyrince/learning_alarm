import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { buildApp } from '../dist/application.js';
import { HttpError } from '../dist/lib/http-error.js';
import { createAiQuestionClient } from '../dist/modules/generation-jobs/ai-client.js';
import { createGenerationJobService } from '../dist/modules/generation-jobs/service.js';

const serviceToken = 's'.repeat(48);
const cronSecret = 'c'.repeat(48);
const ownerId = randomUUID();
const otherUserId = randomUUID();
const alarmId = randomUUID();
const otherAlarmId = randomUUID();
const requestId = randomUUID();
const now = new Date('2026-03-01T10:00:00.000Z');
const question = {
    topic: 'English',
    prompt: 'English vocabulary',
    question: 'Choose a synonym for brief.',
    selections: ['short', 'late', 'wide'],
    answer: 'short',
    explanation: 'Brief means short in duration or length.',
    difficulty: '보통',
};
const aiResult = {
    question,
    generationAttempts: 1,
    providerUsage: [
        { provider: 'openai', role: 'generator', inputTokens: 10, outputTokens: 10 },
        { provider: 'openai', role: 'validator', inputTokens: 10, outputTokens: 10 },
        { provider: 'anthropic', role: 'validator', inputTokens: 10, outputTokens: 10 },
        { provider: 'gemini', role: 'validator', inputTokens: 10, outputTokens: 10 },
    ],
};

function createMemoryRepository() {
    const alarms = [
        { id: alarmId, userId: ownerId, studyPrompt: question.prompt, difficulty: question.difficulty },
        { id: otherAlarmId, userId: otherUserId, studyPrompt: 'Math', difficulty: '쉬움' },
    ];
    const jobs = new Map();
    const keys = new Map();

    return {
        jobs,
        async createForAlarm(userId, input) {
            const key = `${userId}:${input.idempotencyKey}`;
            const existing = keys.has(key) ? jobs.get(keys.get(key)) : undefined;
            if (existing) {
                if (existing.requestHash !== input.requestHash) {
                    return { status: 'idempotency_conflict' };
                }
                return { status: 'replayed', job: existing };
            }
            const alarm = alarms.find(
                (candidate) =>
                    candidate.id === input.alarmId &&
                    candidate.userId === userId,
            );
            if (!alarm) return { status: 'alarm_not_found' };
            const job = {
                id: randomUUID(),
                userId,
                status: 'queued',
                failureCode: null,
                generationAttempts: undefined,
                question: undefined,
                requestHash: input.requestHash,
                idempotencyKey: input.idempotencyKey,
                studyPrompt: alarm.studyPrompt,
                difficulty: alarm.difficulty,
                createdAt: input.now,
                updatedAt: input.now,
                expiresAt: input.expiresAt,
            };
            jobs.set(job.id, job);
            keys.set(key, job.id);
            return { status: 'created', job };
        },
        async findForUser(userId, jobId) {
            const job = jobs.get(jobId);
            return job?.userId === userId ? job : null;
        },
        async claimNext() {
            const job = [...jobs.values()].find((candidate) => candidate.status === 'queued');
            if (!job) return null;
            job.status = 'running';
            job.updatedAt = now;
            return {
                id: job.id,
                userId: job.userId,
                requestId: job.idempotencyKey,
                studyPrompt: job.studyPrompt,
                difficulty: job.difficulty,
            };
        },
        async recentQuestions() {
            return [];
        },
        async complete(jobId, result, completedAt) {
            const job = jobs.get(jobId);
            assert.equal(job.status, 'running');
            job.status = 'succeeded';
            job.generationAttempts = result.generationAttempts;
            job.question = {
                id: randomUUID(),
                topic: result.question.topic,
                prompt: result.question.prompt,
                question: result.question.question,
                selections: result.question.selections,
                difficulty: result.question.difficulty,
                createdAt: completedAt,
            };
            job.updatedAt = completedAt;
            return true;
        },
        async fail(jobId, failureCode, failedAt) {
            const job = jobs.get(jobId);
            job.status = 'failed';
            job.failureCode = failureCode;
            job.updatedAt = failedAt;
        },
    };
}

function createAuthOptions() {
    return {
        authService: {
            async authenticate(token) {
                if (token === 'owner-token') return { userId: ownerId, role: 'user' };
                if (token === 'other-token') return { userId: otherUserId, role: 'user' };
                throw new HttpError(401, 'INVALID_SESSION', 'Invalid or expired session.');
            },
        },
        userService: {
            async getById() {
                throw new HttpError(404, 'USER_NOT_FOUND', 'User not found.');
            },
            async deleteAccount() {},
        },
    };
}

test('generation jobs are authenticated, idempotent, owner-scoped, and completed by the worker', async (t) => {
    const repository = createMemoryRepository();
    const aiCalls = [];
    const service = createGenerationJobService({
        repository,
        jobTtlHours: 24,
        now: () => now,
        aiClient: {
            async generate(input) {
                aiCalls.push(input);
                return aiResult;
            },
        },
    });
    const app = buildApp({
        logger: false,
        serviceToken,
        cronSecret,
        generationJobService: service,
        ...createAuthOptions(),
    });
    t.after(() => app.close());

    const ownerHeaders = { authorization: 'Bearer owner-token' };
    const payload = { alarmId, requestId };
    const created = await app.inject({
        method: 'POST',
        url: '/v1/question-generation-jobs',
        headers: ownerHeaders,
        payload,
    });
    assert.equal(created.statusCode, 202);
    assert.equal(created.json().job.status, 'queued');
    const jobId = created.json().job.jobId;
    assert.equal(created.headers.location, `/v1/question-generation-jobs/${jobId}`);

    const replay = await app.inject({
        method: 'POST',
        url: '/v1/question-generation-jobs',
        headers: ownerHeaders,
        payload,
    });
    assert.equal(replay.statusCode, 202);
    assert.equal(replay.json().job.jobId, jobId);
    assert.equal(repository.jobs.size, 1);

    const conflict = await app.inject({
        method: 'POST',
        url: '/v1/question-generation-jobs',
        headers: ownerHeaders,
        payload: { alarmId: otherAlarmId, requestId },
    });
    assert.equal(conflict.statusCode, 409);

    const hiddenFromOtherUser = await app.inject({
        method: 'GET',
        url: `/v1/question-generation-jobs/${jobId}`,
        headers: { authorization: 'Bearer other-token' },
    });
    assert.equal(hiddenFromOtherUser.statusCode, 404);

    const unauthorizedWorker = await app.inject({
        method: 'POST',
        url: '/internal/v1/question-generation-jobs/process',
    });
    assert.equal(unauthorizedWorker.statusCode, 401);

    const processed = await app.inject({
        method: 'POST',
        url: '/internal/v1/question-generation-jobs/process',
        headers: { 'x-service-token': serviceToken },
    });
    assert.equal(processed.statusCode, 200);
    assert.deepEqual(processed.json(), { jobId, status: 'succeeded' });
    assert.deepEqual(aiCalls, [{
        jobId,
        requestId,
        studyPrompt: question.prompt,
        difficulty: question.difficulty,
    }]);

    const completed = await app.inject({
        method: 'GET',
        url: `/v1/question-generation-jobs/${jobId}`,
        headers: ownerHeaders,
    });
    assert.equal(completed.statusCode, 200);
    assert.equal(completed.json().status, 'succeeded');
    assert.equal(completed.json().generationAttempts, 1);
    assert.equal(completed.json().question.id !== undefined, true);
    assert.equal('answer' in completed.json().question, false);

    const emptyWorker = await app.inject({
        method: 'POST',
        url: '/internal/v1/question-generation-jobs/process',
        headers: { 'x-service-token': serviceToken },
    });
    assert.equal(emptyWorker.statusCode, 204);

    const invalidCron = await app.inject({
        method: 'GET',
        url: '/internal/v1/question-generation-jobs/process',
        headers: { authorization: 'Bearer invalid' },
    });
    assert.equal(invalidCron.statusCode, 401);
    const cronInvocation = await app.inject({
        method: 'GET',
        url: '/internal/v1/question-generation-jobs/process',
        headers: { authorization: `Bearer ${cronSecret}` },
    });
    assert.equal(cronInvocation.statusCode, 204);
});

test('worker records safe failures and rejects a provider result that changes the alarm snapshot', async () => {
    const repository = createMemoryRepository();
    const failingService = createGenerationJobService({
        repository,
        jobTtlHours: 24,
        now: () => now,
        aiClient: {
            async generate() {
                throw new HttpError(422, 'QUESTION_VALIDATION_FAILED', 'Untrusted upstream detail.');
            },
        },
    });
    const created = await failingService.create(ownerId, { alarmId, requestId });
    const failed = await failingService.processNext();
    assert.deepEqual(failed, {
        jobId: created.job.jobId,
        status: 'failed',
        failureCode: 'QUESTION_VALIDATION_FAILED',
    });
    assert.equal((await failingService.get(ownerId, created.job.jobId)).failureCode, 'QUESTION_VALIDATION_FAILED');
    assert.equal(await failingService.processNext(), null);

    const mismatchRepository = createMemoryRepository();
    const mismatchService = createGenerationJobService({
        repository: mismatchRepository,
        jobTtlHours: 24,
        now: () => now,
        aiClient: {
            async generate() {
                return {
                    ...aiResult,
                    question: { ...question, prompt: 'Different prompt' },
                };
            },
        },
    });
    const mismatchJob = await mismatchService.create(ownerId, {
        alarmId,
        requestId: randomUUID(),
    });
    const mismatch = await mismatchService.processNext();
    assert.deepEqual(mismatch, {
        jobId: mismatchJob.job.jobId,
        status: 'failed',
        failureCode: 'AI_INVALID_RESPONSE',
    });
});

test('AI client authenticates server-to-server and validates the response envelope', async () => {
    let requestUrl;
    let requestInit;
    const input = {
        jobId: randomUUID(),
        requestId,
        studyPrompt: question.prompt,
        difficulty: question.difficulty,
    };

    const responseClient = createAiQuestionClient({
        baseUrl: 'https://ai.example.invalid',
        serviceToken,
        timeoutMs: 1000,
        fetchImpl: async (url, init) => {
            requestUrl = String(url);
            requestInit = init;
            return new Response(JSON.stringify({ jobId: input.jobId, ...aiResult }), {
                status: 200,
                headers: { 'content-type': 'application/json' },
            });
        },
    });
    const result = await responseClient.generate(input);
    assert.equal(result.question.answer, 'short');
    assert.equal(requestUrl, 'https://ai.example.invalid/internal/v1/questions/generate');
    assert.equal(requestInit.headers['x-service-token'], serviceToken);
    assert.equal(JSON.parse(requestInit.body).jobId, input.jobId);
    assert.equal(requestUrl.includes(serviceToken), false);

    const invalidResponseClient = createAiQuestionClient({
        baseUrl: 'https://ai.example.invalid',
        serviceToken,
        timeoutMs: 1000,
        fetchImpl: async () => new Response(JSON.stringify({
            jobId: input.jobId,
            ...aiResult,
            question: { ...question, answer: 'not-an-option' },
        }), { status: 200 }),
    });
    await assert.rejects(
        invalidResponseClient.generate(input),
        (error) => error instanceof HttpError && error.code === 'AI_INVALID_RESPONSE',
    );

    const noTokenClient = createAiQuestionClient({
        baseUrl: 'https://ai.example.invalid',
        timeoutMs: 1000,
        fetchImpl: async () => {
            throw new Error('Should not be called without a token.');
        },
    });
    await assert.rejects(
        noTokenClient.generate(input),
        (error) => error instanceof HttpError && error.code === 'AI_SERVICE_AUTH_UNAVAILABLE',
    );

    const timeoutClient = createAiQuestionClient({
        baseUrl: 'https://ai.example.invalid',
        serviceToken,
        timeoutMs: 10,
        fetchImpl: async (_url, init) =>
            new Promise((_resolve, reject) => {
                init.signal.addEventListener('abort', () => reject(init.signal.reason), {
                    once: true,
                });
            }),
    });
    await assert.rejects(
        timeoutClient.generate(input),
        (error) => error instanceof HttpError && error.statusCode === 504,
    );

    const rejectedClient = createAiQuestionClient({
        baseUrl: 'https://ai.example.invalid',
        serviceToken,
        timeoutMs: 1000,
        fetchImpl: async () => new Response(JSON.stringify({
            error: { code: 'QUESTION_VALIDATION_FAILED' },
        }), { status: 422 }),
    });
    await assert.rejects(
        rejectedClient.generate(input),
        (error) => error instanceof HttpError && error.code === 'QUESTION_VALIDATION_FAILED',
    );
});
