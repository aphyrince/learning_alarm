import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { buildApp as buildAiApp } from '../ai-question-api/dist/application.js';
import { loadConfig } from '../ai-question-api/dist/config/env.js';
import { createQuestionGenerationService } from '../ai-question-api/dist/modules/generation/create-service.js';
import { HttpError as AiHttpError } from '../ai-question-api/dist/lib/http-error.js';
import { buildApp as buildAppApi } from '../app-api/dist/application.js';
import { createAiQuestionClient } from '../app-api/dist/modules/generation-jobs/ai-client.js';
import { createGenerationJobService } from '../app-api/dist/modules/generation-jobs/service.js';
import { HttpError } from '../app-api/dist/lib/http-error.js';
import { createQ3cGenerationService } from '../app-api/scripts/q3c-pipeline.js';
import { createRecommendationAnalysisService } from '../ai-question-api/dist/modules/generation/recommendation.js';
import { createRecommendationAiClient } from '../app-api/dist/modules/recommendations/ai-client.js';
import { createRecommendationRepository } from '../app-api/dist/modules/recommendations/repository.js';
import { createRecommendationService } from '../app-api/dist/modules/recommendations/service.js';
import { createGenerationJobRepository } from '../app-api/dist/modules/generation-jobs/repository.js';
import { createQuestionRepository } from '../app-api/dist/modules/questions/repository.js';
import { createQuestionService } from '../app-api/dist/modules/questions/service.js';

const appRequire = createRequire(new URL('../app-api/package.json', import.meta.url));
const { PGlite } = await import(pathToFileURL(appRequire.resolve('@electric-sql/pglite')).href);
const { drizzle } = await import(pathToFileURL(appRequire.resolve('drizzle-orm/pglite')).href);

const serviceToken = 'integration-secret-token-'.padEnd(48, 'x');
const userId = randomUUID();
const alarmId = randomUUID();
const requestId = randomUUID();
const studyPrompt = 'English vocabulary';
const difficulty = '보통';

function createMemoryJobRepository() {
    const jobs = new Map();
    return {
        async createForAlarm(ownerId, input) {
            const existing = [...jobs.values()].find(
                (job) => job.userId === ownerId && job.idempotencyKey === input.idempotencyKey,
            );
            if (existing) {
                return existing.requestHash === input.requestHash
                    ? { status: 'replayed', job: existing }
                    : { status: 'idempotency_conflict' };
            }
            if (ownerId !== userId || input.alarmId !== alarmId) {
                return { status: 'alarm_not_found' };
            }
            const job = {
                id: randomUUID(),
                userId: ownerId,
                idempotencyKey: input.idempotencyKey,
                requestHash: input.requestHash,
                status: 'queued',
                failureCode: null,
                generationAttempts: undefined,
                question: undefined,
                studyPrompt,
                difficulty,
                createdAt: input.now,
                updatedAt: input.now,
                expiresAt: input.expiresAt,
            };
            jobs.set(job.id, job);
            return { status: 'created', job };
        },
        async findForUser(ownerId, jobId) {
            const job = jobs.get(jobId);
            return job?.userId === ownerId ? job : null;
        },
        async claimNext() {
            const job = [...jobs.values()].find((candidate) => candidate.status === 'queued');
            if (!job) return null;
            job.status = 'running';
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
            return true;
        },
        async fail(jobId, failureCode) {
            const job = jobs.get(jobId);
            job.status = 'failed';
            job.failureCode = failureCode;
        },
    };
}

function createUserServices() {
    return {
        authService: {
            async authenticate(token) {
                if (token === 'integration-user-token') return { userId, role: 'user' };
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

function createInternalFetch(aiApp) {
    return async (url, init) => {
        const headers = Object.fromEntries(new Headers(init.headers).entries());
        const injected = await aiApp.inject({
            method: 'POST',
            url: new URL(url).pathname,
            headers,
            payload: init.body,
        });
        return new Response(injected.payload, {
            status: injected.statusCode,
            headers: { 'content-type': 'application/json' },
        });
    };
}

test('recommendation uses both APIs and the worker with a private generated question', async (t) => {
    const client = new PGlite();
    t.after(() => client.close());
    for (const migration of ['0000_faithful_blizzard', '0001_great_proudstar', '0002_strong_victor_mancha', '0003_sad_fat_cobra', '0004_nosy_titania', '0005_eminent_marten_broadcloak', '0006_odd_madame_web']) {
        await client.exec(await readFile(new URL(`../app-api/drizzle/${migration}.sql`, import.meta.url), 'utf8'));
    }
    await client.query('insert into users (id, name, normalized_name) values ($1, $2, $3)', [userId, 'Test', 'test']);
    const db = drizzle(client);
    const config = loadConfig({ NODE_ENV: 'test', AI_PROVIDER_MODE: 'mock' });
    const aiApp = buildAiApp({
        logger: false, serviceToken, generationService: createQuestionGenerationService(config),
        recommendationService: createRecommendationAnalysisService(config),
    });
    const fetchImpl = createInternalFetch(aiApp);
    const clientOptions = { baseUrl: 'http://ai-question-api.test', serviceToken, timeoutMs: 1000, fetchImpl };
    const app = buildAppApi({
        logger: false, serviceToken, ...createUserServices(),
        generationJobService: createGenerationJobService({
            repository: createGenerationJobRepository(db),
            aiClient: createAiQuestionClient(clientOptions), jobTtlHours: 24,
        }),
        questionService: createQuestionService(createQuestionRepository(db)),
        recommendationService: createRecommendationService({
            repository: createRecommendationRepository(db),
            aiClient: createRecommendationAiClient(clientOptions), jobTtlHours: 24,
        }),
    });
    t.after(async () => { await app.close(); await aiApp.close(); });
    const headers = { authorization: 'Bearer integration-user-token' };
    const created = await app.inject({
        method: 'POST', url: '/v1/question-recommendations', headers,
        payload: { requestId: randomUUID(), studyPrompt: '스택', difficulty: '커스텀', customDifficulty: '입문' },
    });
    assert.equal(created.statusCode, 201, created.body);
    assert.equal(created.json().status, 'queued');
    const worked = await app.inject({
        method: 'POST', url: '/internal/v1/question-generation-jobs/process',
        headers: { 'x-service-token': serviceToken },
    });
    assert.equal(worked.json().status, 'succeeded', worked.body);
    const polled = await app.inject({
        method: 'GET', url: `/v1/question-recommendations/${created.json().recommendationId}`, headers,
    });
    assert.equal(polled.json().status, 'ready', polled.body);
    assert.equal(polled.json().question.customDifficulty, '입문');
    assert.equal('answer' in polled.json().question, false);
    const attempt = await app.inject({
        method: 'POST', url: '/v1/question-attempts', headers,
        payload: { requestId: randomUUID(), questionId: polled.json().question.id, submittedAnswer: 'Mock answer', solveTime: 5 },
    });
    assert.equal(attempt.statusCode, 201, attempt.body);
    assert.equal(attempt.json().isCorrect, true);
    const row = (await client.query('select owner_user_id, generation_job_id from questions')).rows[0];
    assert.equal(row.owner_user_id, userId);
    assert.equal(row.generation_job_id, created.json().jobId);
    const publicId = randomUUID();
    await client.query(`insert into questions (id, topic, prompt, question, selections, answer, explanation, difficulty, custom_difficulty)
        values ($1, '스택', '스택', '스택의 삭제 순서는?', '["LIFO","FIFO"]', 'LIFO', 'LIFO', '커스텀', '입문')`, [publicId]);
    await client.query("insert into question_tags (question_id, tag) values ($1, 'mock-topic')", [publicId]);
    const matched = await app.inject({
        method: 'POST', url: '/v1/question-recommendations', headers,
        payload: { requestId: randomUUID(), studyPrompt: '스택', difficulty: '커스텀', customDifficulty: '입문' },
    });
    assert.equal(matched.statusCode, 201, matched.body);
    assert.equal(matched.json().status, 'ready');
    assert.equal(matched.json().question.id, publicId);
});

test('App API stores, dispatches, validates, and returns an AI-generated question end-to-end', async (t) => {
    const aiApp = buildAiApp({
        logger: false,
        serviceToken,
        generationService: createQuestionGenerationService(
            loadConfig({ AI_PROVIDER_MODE: 'mock' }),
        ),
    });
    const jobService = createGenerationJobService({
        repository: createMemoryJobRepository(),
        aiClient: createAiQuestionClient({
            baseUrl: 'http://ai-question-api.test',
            serviceToken,
            timeoutMs: 1000,
            fetchImpl: createInternalFetch(aiApp),
        }),
        jobTtlHours: 24,
    });
    const app = buildAppApi({
        logger: false,
        serviceToken,
        generationJobService: jobService,
        ...createUserServices(),
    });
    t.after(async () => {
        await app.close();
        await aiApp.close();
    });

    const headers = { authorization: 'Bearer integration-user-token' };
    const accepted = await app.inject({
        method: 'POST',
        url: '/v1/question-generation-jobs',
        headers,
        payload: { alarmId, requestId },
    });
    assert.equal(accepted.statusCode, 202);
    const jobId = accepted.json().job.jobId;

    const worked = await app.inject({
        method: 'POST',
        url: '/internal/v1/question-generation-jobs/process',
        headers: { 'x-service-token': serviceToken },
    });
    assert.equal(worked.statusCode, 200);
    assert.deepEqual(worked.json(), { jobId, status: 'succeeded' });

    const status = await app.inject({
        method: 'GET',
        url: `/v1/question-generation-jobs/${jobId}`,
        headers,
    });
    assert.equal(status.statusCode, 200);
    assert.equal(status.json().status, 'succeeded');
    assert.equal(status.json().question.prompt, studyPrompt);
    assert.equal(status.json().question.difficulty, difficulty);
    assert.equal('answer' in status.json().question, false);

    const replay = await app.inject({
        method: 'POST',
        url: '/v1/question-generation-jobs',
        headers,
        payload: { alarmId, requestId },
    });
    assert.equal(replay.statusCode, 200);
    assert.equal(replay.json().job.jobId, jobId);
});

test('upstream validation failure becomes a terminal safe job status', async (t) => {
    const aiApp = buildAiApp({
        logger: false,
        serviceToken,
        generationService: {
            async generate() {
                throw new AiHttpError(
                    422,
                    'QUESTION_VALIDATION_FAILED',
                    'Do not expose provider details.',
                );
            },
        },
    });

    const jobService = createGenerationJobService({
        repository: createMemoryJobRepository(),
        aiClient: createAiQuestionClient({
            baseUrl: 'http://ai-question-api.test',
            serviceToken,
            timeoutMs: 1000,
            fetchImpl: createInternalFetch(aiApp),
        }),
        jobTtlHours: 24,
    });
    const app = buildAppApi({
        logger: false,
        serviceToken,
        generationJobService: jobService,
        ...createUserServices(),
    });
    t.after(async () => {
        await app.close();
        await aiApp.close();
    });

    const headers = { authorization: 'Bearer integration-user-token' };
    const accepted = await app.inject({
        method: 'POST',
        url: '/v1/question-generation-jobs',
        headers,
        payload: { alarmId, requestId: randomUUID() },
    });
    const jobId = accepted.json().job.jobId;
    const processed = await app.inject({
        method: 'POST',
        url: '/internal/v1/question-generation-jobs/process',
        headers: { 'x-service-token': serviceToken },
    });
    assert.equal(processed.statusCode, 200);
    assert.deepEqual(processed.json(), {
        jobId,
        status: 'failed',
        failureCode: 'QUESTION_VALIDATION_FAILED',
    });

    const status = await app.inject({
        method: 'GET',
        url: `/v1/question-generation-jobs/${jobId}`,
        headers,
    });
    assert.equal(status.statusCode, 200);
    assert.equal(status.json().failureCode, 'QUESTION_VALIDATION_FAILED');
    assert.equal(status.json().status, 'failed');
});

test('Q-3C guarded providers run through both APIs and the worker without external access', async (t) => {
    const candidate = {
        topic: 'English vocabulary', prompt: studyPrompt,
        question: 'Choose a synonym for brief.', selections: ['short', 'late', 'wide', 'tall'],
        answer: 'short', explanation: 'Brief means short.', difficulty,
    };
    const review = {
        correctness: 'pass', answerAlignment: 'pass', ambiguity: 'pass', difficultyFit: 'pass',
        explanationCorrectness: 'pass', verdict: 'pass', reasonCodes: [],
    };
    const execution = createQ3cGenerationService(
        { openai: 'mock', anthropic: 'mock', gemini: 'mock' },
        async (url) => {
            const body = String(url).includes('openai.com')
                ? { choices: [{ message: { content: JSON.stringify(candidate) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }
                : String(url).includes('anthropic.com')
                  ? { content: [{ type: 'text', text: JSON.stringify(review) }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }
                  : { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(review) }] } }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 } };
            return new Response(JSON.stringify(body), { status: 200 });
        },
    );
    const aiApp = buildAiApp({ logger: false, serviceToken, generationService: execution.service });
    const jobService = createGenerationJobService({
        repository: createMemoryJobRepository(),
        aiClient: createAiQuestionClient({
            baseUrl: 'http://ai-question-api.test', serviceToken, timeoutMs: 1000,
            fetchImpl: createInternalFetch(aiApp),
        }),
        jobTtlHours: 24,
    });
    const app = buildAppApi({
        logger: false, serviceToken, generationJobService: jobService, ...createUserServices(),
    });
    t.after(async () => { await app.close(); await aiApp.close(); });
    const accepted = await app.inject({
        method: 'POST', url: '/v1/question-generation-jobs',
        headers: { authorization: 'Bearer integration-user-token' },
        payload: { alarmId, requestId: randomUUID() },
    });
    assert.equal(accepted.statusCode, 202);
    const jobId = accepted.json().job.jobId;
    const worked = await app.inject({
        method: 'POST', url: '/internal/v1/question-generation-jobs/process',
        headers: { 'x-service-token': serviceToken },
    });
    assert.deepEqual(worked.json(), { jobId, status: 'succeeded' });
    assert.deepEqual(execution.guard.calls, { openai: 1, anthropic: 1, gemini: 1 });
    assert.equal(execution.reviews.anthropic.verdict, 'pass');
    assert.equal(execution.reviews.gemini.verdict, 'pass');
});
