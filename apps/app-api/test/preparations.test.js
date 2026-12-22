import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { buildApp } from '../dist/application.js';
import { HttpError } from '../dist/lib/http-error.js';
import { createPreparationPayments } from '../dist/modules/recommendations/preparation-payments.js';
import { createPreparationService } from '../dist/modules/recommendations/preparations.js';
import { createGenerationJobRepository } from '../dist/modules/generation-jobs/repository.js';
import { createGenerationJobService } from '../dist/modules/generation-jobs/service.js';
import { createRecommendationRepository } from '../dist/modules/recommendations/repository.js';
import { createRecommendationService } from '../dist/modules/recommendations/service.js';
import { createQuestionRepository } from '../dist/modules/questions/repository.js';
import { createQuestionService } from '../dist/modules/questions/service.js';

async function setup(t, balance = 2) {
    const client = new PGlite();
    t.after(() => client.close());
    for (const migration of [
        '0000_faithful_blizzard', '0001_great_proudstar', '0002_strong_victor_mancha',
        '0003_sad_fat_cobra', '0004_nosy_titania', '0005_eminent_marten_broadcloak',
        '0006_odd_madame_web', '0007_jazzy_jean_grey', '0008_dear_bloodaxe', '0009_held_preparations',
        '0010_store_payments', '0011_pending_signups', '0012_user_messages', '0013_push_tokens',
    ]) await client.exec(await readFile(new URL(`../drizzle/${migration}.sql`, import.meta.url), 'utf8'));
    const userId = randomUUID();
    await client.query('insert into users (id, name, normalized_name) values ($1, $2, $3)', [userId, 'Test', 'test']);
    await client.query('insert into coin_accounts (user_id, balance) values ($1, $2)', [userId, balance]);
    const questionId = randomUUID();
    await client.query(`insert into questions (id, owner_user_id, topic, prompt, question, selections, answer, explanation, difficulty)
        values ($1, $2, '자료구조', '스택', '스택은 어떤 순서인가?', '["LIFO","FIFO"]', 'LIFO', '후입선출', '보통')`,
    [questionId, userId]);
    await client.query("insert into question_tags (question_id, tag) values ($1, 'stack')", [questionId]);
    const secondQuestionId = randomUUID();
    await client.query(`insert into questions (id, owner_user_id, topic, prompt, question, selections, answer, explanation, difficulty)
        values ($1, $2, '자료구조', '스택', '스택 자료구조의 특징은 무엇인가?', '["LIFO","FIFO"]', 'LIFO', '후입선출', '보통')`,
    [secondQuestionId, userId]);
    await client.query("insert into question_tags (question_id, tag) values ($1, 'stack')", [secondQuestionId]);
    const db = drizzle(client);
    const recommendations = createRecommendationService({
        repository: createRecommendationRepository(db),
        aiClient: { async tags() { return ['stack']; }, async match(_input, candidates) { return candidates[0]?.id ?? null; } },
        jobTtlHours: 24,
    });
    const payments = createPreparationPayments(db);
    const service = createPreparationService(payments, recommendations);
    const attempts = createQuestionService(createQuestionRepository(db));
    return { client, userId, questionId, service, attempts, recommendations, payments };
}

const request = (localAlarmId = randomUUID()) => ({
    localAlarmId, requestId: randomUUID(), studyPrompt: '스택', difficulty: '보통', challengePercent: 0,
});
const balance = async (client) => Number((await client.query('select balance from coin_accounts')).rows[0].balance);

test('preparation charges once, returns its ready question and correct submission refunds only penalty once', async (t) => {
    const { client, userId, questionId, service, attempts } = await setup(t);
    const input = request();
    const prepared = await service.create(userId, input);
    assert.equal(prepared.status, 'ready');
    const preparedQuestionId = prepared.recommendation.question.id;
    assert.equal(await balance(client), 0);

    const submission = {
        requestId: randomUUID(), preparationId: prepared.preparationId, questionId: preparedQuestionId,
        submittedAnswer: 'LIFO', solveTime: 30,
    };
    const first = await attempts.createAttempt(userId, submission);
    assert.equal(first.status, 'created');
    assert.equal(first.attempt.isCorrect, true);
    assert.equal(await balance(client), 1);
    const replay = await attempts.createAttempt(userId, submission);
    assert.equal(replay.status, 'replayed');
    assert.equal(await balance(client), 1);
    assert.equal((await client.query('select status from question_preparations')).rows[0].status, 'settled');
    const ledger = await client.query('select amount, type from coin_transactions order by created_at, id');
    assert.deepEqual(ledger.rows.map((row) => [Number(row.amount), row.type]), [[-2, 'spend'], [1, 'refund']]);
});

test('questions scheduled for delivery stay out of the question list until they are solved', async (t) => {
    const { userId, service, attempts } = await setup(t, 6);
    const ids = async () => (await attempts.list(userId, 50, 0)).map((question) => question.id);
    assert.equal((await ids()).length, 2);

    const prepared = await service.create(userId, request());
    const preparedQuestionId = prepared.recommendation.question.id;
    assert.equal((await ids()).includes(preparedQuestionId), false);
    assert.equal((await ids()).length, 1);

    const detail = await service.get(userId, prepared.localAlarmId);
    assert.equal(detail.requestPrice, 1);
    assert.equal(detail.penalty, 1);

    await attempts.createAttempt(userId, {
        requestId: randomUUID(), preparationId: prepared.preparationId, questionId: preparedQuestionId,
        submittedAnswer: 'FIFO', solveTime: 10,
    });
    assert.equal((await ids()).includes(preparedQuestionId), true);
});

test('disabling an alarm holds its ready question and re-enabling reuses it without a second price', async (t) => {
    const { client, userId, service, attempts } = await setup(t, 5);
    const input = request();
    const prepared = await service.create(userId, input);
    assert.equal(await balance(client), 3);

    const held = await service.cancel(userId, input.localAlarmId, 'disabled');
    assert.deepEqual(held, { cancelled: true, refunded: 'penalty', held: true });
    assert.equal(await balance(client), 4);
    assert.equal((await client.query('select status from question_preparations')).rows[0].status, 'held');
    assert.equal(await service.get(userId, input.localAlarmId), null);

    const different = await service.resume(userId, { ...input, requestId: randomUUID(), studyPrompt: '큐' });
    assert.equal(different.resumed, false);
    assert.equal(await balance(client), 4);

    const resumed = await service.resume(userId, { ...input, requestId: randomUUID() });
    assert.equal(resumed.resumed, true);
    assert.equal(resumed.preparation.preparationId, prepared.preparationId);
    assert.equal(resumed.preparation.status, 'ready');
    assert.equal(await balance(client), 3);
    assert.equal((await service.resume(userId, { ...input, requestId: randomUUID() })).resumed, true);
    assert.equal(await balance(client), 3);

    const second = await attempts.createAttempt(userId, {
        requestId: randomUUID(), preparationId: prepared.preparationId,
        questionId: prepared.recommendation.question.id, submittedAnswer: 'LIFO', solveTime: 5,
    });
    assert.equal(second.status, 'created');
    assert.equal(await balance(client), 4);
});

test('held questions remain reusable after a replacement preparation with the same settings', async (t) => {
    const { client, userId, service, attempts } = await setup(t, 8);
    const thirdQuestionId = randomUUID();
    await client.query(`insert into questions (id, owner_user_id, topic, prompt, question, selections, answer, explanation, difficulty)
        values ($1, $2, '자료구조', '스택', '함수 호출 스택은 가장 최근 호출을 어떤 규칙으로 처리하나요?', '["LIFO","FIFO"]', 'LIFO', '후입선출', '보통')`,
    [thirdQuestionId, userId]);
    await client.query("insert into question_tags (question_id, tag) values ($1, 'stack')", [thirdQuestionId]);
    const input = request();
    await service.create(userId, input);
    await service.cancel(userId, input.localAlarmId, 'disabled');
    await service.cancel(userId, input.localAlarmId, 'settings_changed');
    assert.equal((await client.query('select status from question_preparations')).rows[0].status, 'cancelled');
    assert.equal((await service.resume(userId, { ...input, requestId: randomUUID() })).resumed, false);

    const again = request(input.localAlarmId);
    const held = await service.create(userId, again);
    await service.cancel(userId, input.localAlarmId, 'disabled');
    const replacement = await service.create(userId, { ...again, requestId: randomUUID() });
    assert.equal(replacement.status, 'ready');
    const statuses = (await client.query('select status from question_preparations order by created_at, id')).rows.map((row) => row.status);
    assert.equal(statuses.filter((status) => status === 'cancelled').length, 1);
    assert.equal(statuses.filter((status) => status === 'held').length, 1);
    assert.equal(statuses.includes('ready'), true);

    await attempts.createAttempt(userId, {
        requestId: randomUUID(),
        preparationId: replacement.preparationId,
        questionId: replacement.recommendation.question.id,
        submittedAnswer: 'LIFO',
        solveTime: 5,
    });
    const resumed = await service.resume(userId, { ...again, requestId: randomUUID() });
    assert.equal(resumed.resumed, true);
    assert.equal(resumed.preparation.preparationId, held.preparationId);
    assert.equal(await balance(client), 4);
});

test('resuming a held question needs the penalty again and fails without balance', async (t) => {
    const { client, userId, service } = await setup(t, 2);
    const input = request();
    await service.create(userId, input);
    await service.cancel(userId, input.localAlarmId, 'disabled');
    await client.query('update coin_accounts set balance = 0');
    await assert.rejects(service.resume(userId, { ...input, requestId: randomUUID() }), { code: 'INSUFFICIENT_BALANCE' });
    assert.equal((await client.query('select status from question_preparations')).rows[0].status, 'held');
});

test('wrong and give-up attempts keep prepaid penalty without a second debit', async (t) => {
    const { client, userId, questionId, service, attempts } = await setup(t, 6);
    const first = await service.create(userId, request());
    const second = await service.create(userId, request());
    const wrong = await attempts.createAttempt(userId, {
        requestId: randomUUID(), preparationId: first.preparationId, questionId: first.recommendation.question.id,
        submittedAnswer: 'FIFO', solveTime: 10,
    });
    const giveUp = await attempts.createAttempt(userId, {
        requestId: randomUUID(), preparationId: second.preparationId, questionId: second.recommendation.question.id,
        giveUp: true, solveTime: 10,
    });
    assert.equal(wrong.attempt.isCorrect, false);
    assert.equal(giveUp.attempt.giveUp, true);
    assert.equal(await balance(client), 2);
    assert.equal((await client.query('select count(*)::int as count from coin_transactions where type = $1', ['spend'])).rows[0].count, 2);
});

test('existing matching preparation is reused and settings changes require cancellation first', async (t) => {
    const { client, userId, service } = await setup(t, 5);
    const input = request();
    const prepared = await service.create(userId, input);
    const sameSettings = await service.create(userId, { ...input, requestId: randomUUID() });
    assert.equal(sameSettings.preparationId, prepared.preparationId);
    assert.equal(await balance(client), 3);
    await assert.rejects(service.create(userId, { ...input, requestId: randomUUID(), studyPrompt: '큐' }), { code: 'PREPARATION_EXISTS' });
    await service.cancel(userId, input.localAlarmId, 'settings_changed');
    assert.equal(await balance(client), 4);
    const changed = await service.create(userId, { ...input, requestId: randomUUID(), studyPrompt: '큐' });
    assert.notEqual(changed.preparationId, prepared.preparationId);
    assert.equal(await balance(client), 2);
});

test('synchronous generation failure refunds both reserved amounts', async (t) => {
    const { client, userId } = await setup(t);
    const payments = createPreparationPayments(drizzle(client));
    let failed = false;
    const recommendations = createRecommendationService({
        repository: createRecommendationRepository(drizzle(client)),
        aiClient: { async tags() {
            if (!failed) { failed = true; throw new Error('AI unavailable'); }
            return ['stack'];
        }, async match(_input, candidates) { return candidates[0]?.id ?? null; } },
        jobTtlHours: 24,
    });
    const service = createPreparationService(payments, recommendations);
    const first = request();
    await assert.rejects(service.create(userId, first), /AI unavailable/);
    assert.equal(await balance(client), 2);
    assert.equal((await client.query('select status from question_preparations')).rows[0].status, 'failed');
    const retry = await service.create(userId, { ...first, requestId: randomUUID() });
    assert.equal(retry.status, 'ready');
    assert.equal(await balance(client), 0);
    assert.equal((await client.query('select count(*)::int as count from coin_transactions')).rows[0].count, 3);
});

test('HTTP API requires paid preparations instead of legacy free recommendations', async (t) => {
    const { client, userId, service, recommendations } = await setup(t, 4);
    const app = buildApp({
        logger: false,
        userService: {},
        authService: { async authenticate(token) {
            if (token === 'owner') return { userId, role: 'user' };
            throw new HttpError(401, 'INVALID_SESSION', 'Invalid session.');
        } },
        recommendationService: recommendations,
        preparationService: service,
        generationJobService: {
            async create() { throw new Error('Legacy generation route should be blocked.'); },
            async get() { throw new Error('Unexpected generation status read.'); },
            async processNext() { return null; },
        },
    });
    t.after(() => app.close());
    const headers = { authorization: 'Bearer owner' };
    assert.equal((await app.inject({ method: 'POST', url: '/v1/question-recommendations', headers, payload: {} })).statusCode, 410);
    assert.equal((await app.inject({
        method: 'POST', url: '/v1/question-generation-jobs', headers,
        payload: { alarmId: randomUUID(), requestId: randomUUID() },
    })).statusCode, 410);
    const body = request();
    const queued = await app.inject({
        method: 'POST', url: '/v1/question-preparations', headers, payload: body,
    });
    assert.equal(queued.statusCode, 201, queued.body);
    assert.equal(queued.json().status, 'ready');
    assert.equal(await balance(client), 2);
    const replay = await app.inject({ method: 'POST', url: '/v1/question-preparations', headers, payload: body });
    assert.equal(replay.statusCode, 200);
    assert.equal(replay.json().preparationId, queued.json().preparationId);
    assert.equal(await balance(client), 2);
});

test('queued AI generation becomes a ready paid preparation and worker failure refunds both charges', async (t) => {
    const { client, userId, service, attempts } = await setup(t, 4);
    await client.query('delete from question_tags');
    let generationCount = 0;
    const worker = createGenerationJobService({
        repository: createGenerationJobRepository(drizzle(client)),
        jobTtlHours: 24,
        aiClient: { async generate(job) {
            generationCount += 1;
            if (generationCount === 2) throw new Error('provider unavailable');
            return {
                question: {
                    topic: '자료구조', prompt: job.studyPrompt, question: '스택은 어떤 방식인가?',
                    selections: ['LIFO', 'FIFO'], answer: 'LIFO', explanation: '후입선출입니다.',
                    difficulty: job.difficulty,
                },
                generationAttempts: 1, providerUsage: [],
            };
        } },
    });

    test('duplicate generation fails a preparation and refunds its charges', async (t) => {
        const { client, userId, service } = await setup(t, 6);
        const first = await service.create(userId, request());
        assert.equal(first.status, 'ready');
        await client.query('delete from question_tags');
        const nextInput = request();
        const pending = await service.create(userId, nextInput);
        assert.equal(pending.status, 'pending');
        const worker = createGenerationJobService({
            repository: createGenerationJobRepository(drizzle(client)),
            jobTtlHours: 24,
            aiClient: { async generate(job) {
                return {
                    question: {
                        topic: '자료구조', prompt: job.studyPrompt,
                        question: first.recommendation.question.question,
                        selections: ['LIFO', 'FIFO'], answer: 'LIFO', explanation: '후입선출입니다.',
                        difficulty: job.difficulty,
                    },
                    generationAttempts: 1, providerUsage: [],
                };
            } },
        });
        assert.equal((await worker.processNext()).failureCode, 'DUPLICATE_QUESTION');
        assert.equal((await service.get(userId, nextInput.localAlarmId)).status, 'failed');
        assert.equal(await balance(client), 4);
    });

    const firstInput = request();
    const firstQueued = await service.create(userId, firstInput);
    assert.equal(firstQueued.status, 'pending');
    assert.equal(firstQueued.recommendation.status, 'queued');
    assert.equal(await balance(client), 2);
    assert.equal((await worker.processNext()).status, 'succeeded');
    const firstReady = await service.get(userId, firstInput.localAlarmId);
    assert.equal(firstReady.status, 'ready');
    const firstAttempt = await attempts.createAttempt(userId, {
        requestId: randomUUID(), preparationId: firstReady.preparationId,
        questionId: firstReady.recommendation.question.id, submittedAnswer: 'LIFO', solveTime: 20,
    });
    assert.equal(firstAttempt.attempt.isCorrect, true);
    assert.equal(await balance(client), 3);

    const secondInput = request();
    await service.create(userId, secondInput);
    assert.equal((await worker.processNext()).status, 'failed');
    const failed = await service.get(userId, secondInput.localAlarmId);
    assert.equal(failed.status, 'failed');
    assert.equal(await balance(client), 3);
});

test('preparation status polling processes its queued job and returns the generated question', async (t) => {
    const { client, userId, recommendations } = await setup(t, 6);
    await client.query('delete from question_tags');
    let generationCount = 0;
    const worker = createGenerationJobService({
        repository: createGenerationJobRepository(drizzle(client)),
        jobTtlHours: 24,
        aiClient: {
            async generate(job) {
                generationCount += 1;
                return {
                    question: {
                        topic: '자료구조',
                        prompt: job.studyPrompt,
                        question: `생성한 스택 질문 (${generationCount})의 답은 무엇인가요?`,
                        selections: ['먼저', '나중에'],
                        answer: '나중에',
                        explanation: '스택은 후입선출 구조입니다.',
                        difficulty: job.difficulty,
                    },
                    generationAttempts: 1,
                    providerUsage: [],
                };
            },
        },
    });
    const service = createPreparationService(
        createPreparationPayments(drizzle(client)),
        recommendations,
        { processQueuedJob: worker.processJob },
    );
    const firstInput = request();
    const secondInput = request();
    const firstPending = await service.create(userId, firstInput);
    const secondPending = await service.create(userId, secondInput);
    assert.equal(firstPending.recommendation.status, 'queued');
    assert.equal(secondPending.recommendation.status, 'queued');

    const secondReady = await service.get(userId, secondInput.localAlarmId);
    assert.equal(secondReady.status, 'ready');
    assert.equal(secondReady.recommendation.status, 'ready');
    assert.equal(
        secondReady.recommendation.question.question,
        '생성한 스택 질문 (1)의 답은 무엇인가요?',
    );
    assert.equal(generationCount, 1);
    const firstJob = await client.query(
        'select status from question_generation_jobs where id = $1',
        [firstPending.recommendation.jobId],
    );
    assert.equal(firstJob.rows[0].status, 'queued');

    const firstReady = await service.get(userId, firstInput.localAlarmId);
    assert.equal(firstReady.status, 'ready');
    assert.equal(firstReady.recommendation.question.question, '생성한 스택 질문 (2)의 답은 무엇인가요?');
    assert.equal(generationCount, 2);

    const repeated = await service.get(userId, secondInput.localAlarmId);
    assert.equal(repeated.status, 'ready');
    assert.equal(generationCount, 2);
    assert.equal(await balance(client), 2);
});
