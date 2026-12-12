import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { buildApp } from '../dist/application.js';
import { HttpError } from '../dist/lib/http-error.js';
import { createGenerationJobRepository } from '../dist/modules/generation-jobs/repository.js';
import { createGenerationJobService } from '../dist/modules/generation-jobs/service.js';
import { createRecommendationRepository } from '../dist/modules/recommendations/repository.js';
import { createRecommendationService } from '../dist/modules/recommendations/service.js';
import { createQuestionRepository } from '../dist/modules/questions/repository.js';
import { createQuestionService } from '../dist/modules/questions/service.js';

const userId = randomUUID();
const otherId = randomUUID();
const topic = '스택 자료구조';
const input = () => ({ requestId: randomUUID(), studyPrompt: topic, difficulty: '보통' });

async function setup(t) {
    const client = new PGlite();
    t.after(() => client.close());
    for (const migration of ['0000_faithful_blizzard', '0001_great_proudstar', '0002_strong_victor_mancha', '0003_sad_fat_cobra', '0004_nosy_titania', '0005_eminent_marten_broadcloak', '0006_odd_madame_web']) {
        await client.exec(await readFile(new URL(`../drizzle/${migration}.sql`, import.meta.url), 'utf8'));
    }
    await client.query('insert into users (id, name, normalized_name) values ($1, $2, $3), ($4, $5, $6)',
        [userId, 'Test', 'test', otherId, 'Other', 'other']);
    const db = drizzle(client);
    const recommendationRepository = createRecommendationRepository(db);
    const seen = [];
    const ai = {
        async tags() { return ['stack']; },
        async match(_topic, candidates) { seen.push(candidates); return candidates[0]?.id ?? null; },
    };
    const service = createRecommendationService({ repository: recommendationRepository, aiClient: ai, jobTtlHours: 24 });
    const jobs = createGenerationJobService({
        repository: createGenerationJobRepository(db),
        jobTtlHours: 24,
        aiClient: { async generate(job) {
            return {
                question: {
                    topic: '자료구조', prompt: job.studyPrompt, question: '스택은 어떤 순서로 삭제합니까?',
                    selections: ['LIFO', 'FIFO', '정렬순', '무작위'], answer: 'LIFO',
                    explanation: '마지막에 삽입한 항목을 먼저 삭제합니다.', difficulty: job.difficulty,
                },
                generationAttempts: 1, providerUsage: [],
            };
        } },
    });
    const app = buildApp({
        logger: false, recommendationService: service,
        authService: { async authenticate(token) {
            if (token === 'owner') return { userId, role: 'user' };
            if (token === 'other') return { userId: otherId, role: 'user' };
            throw new HttpError(401, 'INVALID_SESSION', 'Invalid session.');
        } },
        userService: {},
    });
    t.after(() => app.close());
    return { client, db, service, jobs, app, seen };
}

async function insertQuestion(client, owner, tagged = true, difficulty = '보통') {
    const id = randomUUID();
    await client.query(`insert into questions (id, owner_user_id, topic, prompt, question, selections, answer, explanation, difficulty)
        values ($1, $2, '자료구조', $3, '스택 삭제 순서는?', '["LIFO","FIFO"]', 'LIFO', '설명', $4)`,
    [id, owner, topic, difficulty]);
    if (tagged) await client.query("insert into question_tags (question_id, tag) values ($1, 'stack')", [id]);
    return id;
}

test('recommendation selects visible unseen tagged candidates and falls back to one atomic generated question', async (t) => {
    const { client, app, jobs, seen } = await setup(t);
    const publicId = await insertQuestion(client, null);
    await insertQuestion(client, otherId);
    await insertQuestion(client, userId, false);
    await insertQuestion(client, userId, true, '쉬움');
    const payload = input();
    const headers = { authorization: 'Bearer owner' };
    const first = await app.inject({ method: 'POST', url: '/v1/question-recommendations', headers, payload });
    assert.equal(first.statusCode, 201, first.body);
    assert.equal(first.json().status, 'ready');
    assert.equal(first.json().question.id, publicId);
    assert.equal('answer' in first.json().question, false);
    assert.equal('explanation' in first.json().question, false);
    assert.deepEqual(seen[0].map((candidate) => candidate.id), [publicId]);
    const replay = await app.inject({ method: 'POST', url: '/v1/question-recommendations', headers, payload });
    assert.equal(replay.statusCode, 200);
    assert.equal(replay.json().recommendationId, first.json().recommendationId);
    assert.equal((await app.inject({ method: 'POST', url: '/v1/question-recommendations', headers, payload: { ...payload, studyPrompt: 'different' } })).statusCode, 409);
    assert.equal((await app.inject({ method: 'GET', url: `/v1/question-recommendations/${first.json().recommendationId}`, headers: { authorization: 'Bearer other' } })).statusCode, 404);

    const second = await app.inject({ method: 'POST', url: '/v1/question-recommendations', headers, payload: input() });
    assert.equal(second.statusCode, 201, second.body);
    assert.equal(second.json().status, 'queued');
    assert.equal((await jobs.processNext()).status, 'succeeded');
    const completed = await app.inject({ method: 'GET', url: `/v1/question-recommendations/${second.json().recommendationId}`, headers });
    assert.equal(completed.statusCode, 200, completed.body);
    assert.equal(completed.json().status, 'ready');
    const questionId = completed.json().question.id;
    assert.notEqual(questionId, publicId);
    const row = (await client.query(`select j.status, q.id, t.tag, r.question_id
        from question_generation_jobs j join questions q on q.generation_job_id = j.id
        join question_tags t on t.question_id = q.id join question_recommendations r on r.generation_job_id = j.id
        where j.id = $1`, [second.json().jobId])).rows[0];
    assert.deepEqual(row, { status: 'succeeded', id: questionId, tag: 'stack', question_id: questionId });
    const third = await app.inject({ method: 'POST', url: '/v1/question-recommendations', headers, payload: input() });
    assert.equal(third.json().status, 'queued');
});

test('custom difficulty is validated and persisted through the job and question', async (t) => {
    const { app, jobs } = await setup(t);
    const headers = { authorization: 'Bearer owner' };
    const payload = { ...input(), difficulty: '커스텀', customDifficulty: '대학 입문 수준' };
    assert.equal((await app.inject({ method: 'POST', url: '/v1/question-recommendations', headers, payload: { ...payload, customDifficulty: undefined } })).statusCode, 400);
    assert.equal((await app.inject({ method: 'POST', url: '/v1/question-recommendations', headers, payload: { ...payload, difficulty: '쉬움' } })).statusCode, 400);
    const created = await app.inject({ method: 'POST', url: '/v1/question-recommendations', headers, payload });
    assert.equal(created.statusCode, 201, created.body);
    assert.equal((await jobs.processNext()).status, 'succeeded');
    const ready = await app.inject({ method: 'GET', url: `/v1/question-recommendations/${created.json().recommendationId}`, headers });
    assert.equal(ready.json().question.difficulty, '커스텀');
    assert.equal(ready.json().question.customDifficulty, '대학 입문 수준');
});

test('idempotent concurrent requests create one job and rejected validation saves no question', async (t) => {
    const { client, service, db } = await setup(t);
    const payload = input();
    const [a, b] = await Promise.all([service.create(userId, payload), service.create(userId, payload)]);
    assert.equal(a.recommendation.recommendationId, b.recommendation.recommendationId);
    assert.equal((await client.query('select count(*)::int as n from question_generation_jobs')).rows[0].n, 1);
    const jobs = createGenerationJobService({
        repository: createGenerationJobRepository(db), jobTtlHours: 24,
        aiClient: { async generate() { throw new HttpError(422, 'QUESTION_VALIDATION_FAILED', 'Rejected.'); } },
    });
    assert.equal((await jobs.processNext()).status, 'failed');
    assert.equal((await service.get(userId, a.recommendation.recommendationId)).status, 'failed');
    assert.equal((await client.query('select count(*)::int as n from questions')).rows[0].n, 0);
});

test('concurrent different requests cannot deliver the same question twice', async (t) => {
    const { client, service } = await setup(t);
    const questionId = await insertQuestion(client, null);
    const [a, b] = await Promise.all([service.create(userId, input()), service.create(userId, input())]);
    assert.deepEqual([a.recommendation.status, b.recommendation.status].sort(), ['queued', 'ready']);
    assert.equal([a, b].find((item) => item.recommendation.status === 'ready').recommendation.question.id, questionId);
    assert.equal((await client.query('select count(*)::int as n from question_recommendations where question_id = $1', [questionId])).rows[0].n, 1);
});

test('duplicate question content is excluded and a repeated generated question fails closed', async (t) => {
    const { client, db, service } = await setup(t);
    await insertQuestion(client, null);
    await insertQuestion(client, null);
    const first = await service.create(userId, input());
    assert.equal(first.recommendation.status, 'ready');
    const second = await service.create(userId, input());
    assert.equal(second.recommendation.status, 'queued');
    let generationInput;
    const jobs = createGenerationJobService({
        repository: createGenerationJobRepository(db),
        jobTtlHours: 24,
        aiClient: { async generate(job) {
            generationInput = job;
            return {
                question: {
                    topic: '자료구조', prompt: job.studyPrompt, question: '스택 삭제 순서는!',
                    selections: ['LIFO', 'FIFO'], answer: 'LIFO',
                    explanation: '후입선출입니다.', difficulty: job.difficulty,
                },
                generationAttempts: 1, providerUsage: [],
            };
        } },
    });
    assert.deepEqual(await jobs.processNext(), {
        jobId: second.recommendation.jobId, status: 'failed', failureCode: 'DUPLICATE_QUESTION',
    });
    assert.deepEqual(generationInput.excludedQuestions, ['스택 삭제 순서는?']);
    assert.equal((await service.get(userId, second.recommendation.recommendationId)).status, 'failed');
    assert.equal((await client.query('select count(*)::int as n from questions')).rows[0].n, 2);
});

test('identical request settings reuse user-scoped tags without another AI classification', async (t) => {
    const { db } = await setup(t);
    let tagCalls = 0;
    const service = createRecommendationService({
        repository: createRecommendationRepository(db), jobTtlHours: 24,
        aiClient: {
            async tags() { tagCalls += 1; return ['stack']; },
            async match(_topic, candidates) { return candidates[0]?.id ?? null; },
        },
    });
    await service.create(userId, input());
    await service.create(userId, input());
    assert.equal(tagCalls, 1);
    await service.create(userId, { ...input(), difficulty: '쉬움' });
    await service.create(otherId, input());
    assert.equal(tagCalls, 3);
});

test('text comparison catches close duplicates without conflating arithmetic operators', async () => {
    const { isSimilarQuestion } = await import('../dist/modules/questions/question-history.js');
    assert.equal(isSimilarQuestion('스택에서 데이터를 삭제하는 순서는 무엇인가요?', '스택에서 데이터를 삭제하는 순서는 무엇인가요!'), true);
    assert.equal(isSimilarQuestion('What is the result of multiplying the number 100 by 2?', 'What is the result of multiplying the number 101 by 2?'), true);
    assert.equal(isSimilarQuestion('1 + 1 = ?', '1 - 1 = ?'), false);
    assert.equal(isSimilarQuestion('스택의 삽입 순서는?', '큐의 삭제 순서는?'), false);
});

test('analysis failure does not create a recommendation or generation job', async (t) => {
    const { client, db } = await setup(t);
    const service = createRecommendationService({
        repository: createRecommendationRepository(db), jobTtlHours: 24,
        aiClient: { async tags() { throw new HttpError(503, 'AI_SERVICE_UNAVAILABLE', 'Unavailable.'); } },
    });
    await assert.rejects(service.create(userId, input()), { code: 'AI_SERVICE_UNAVAILABLE' });
    assert.equal((await client.query('select count(*)::int as n from question_recommendations')).rows[0].n, 0);
    assert.equal((await client.query('select count(*)::int as n from question_generation_jobs')).rows[0].n, 0);
});

test('a tag persistence failure rolls back question and job success together', async (t) => {
    const { client, service, jobs } = await setup(t);
    const result = await service.create(userId, input());
    await client.exec(`create function reject_tag() returns trigger language plpgsql as $$
        begin raise exception 'test failure'; end $$;
        create trigger reject_tag before insert on question_tags for each row execute function reject_tag();`);
    await assert.rejects(jobs.processNext());
    assert.equal((await client.query('select count(*)::int as n from questions')).rows[0].n, 0);
    assert.equal((await service.get(userId, result.recommendation.recommendationId)).status, 'running');
});

test('first non-give-up results in matching topics adjust the generated difficulty without counting repeats', async (t) => {
    const { client, db, service } = await setup(t);
    for (let i = 0; i < 10; i += 1) {
        const id = await insertQuestion(client, userId);
        await client.query(`insert into question_attempts (user_id, question_id, submitted_answer, is_correct, solve_time_seconds, idempotency_key)
            values ($1, $2, $3, $4, 5, $5)`, [userId, id, i < 7 ? 'LIFO' : 'FIFO', i < 7, `first-${i}`]);
        if (i === 0) await client.query(`insert into question_attempts (user_id, question_id, submitted_answer, is_correct, solve_time_seconds, idempotency_key, created_at)
            values ($1, $2, 'FIFO', false, 5, 'repeat', now() + interval '1 second')`, [userId, id]);
    }
    const repo = createRecommendationRepository(db);
    const history = await repo.recentResults(userId, ['stack']);
    assert.equal(history.length, 10);
    assert.equal(history.filter(Boolean).length, 7);
    const result = await service.create(userId, input());
    assert.equal(result.recommendation.status, 'queued');
    const job = (await client.query('select difficulty_snapshot from question_generation_jobs where id = $1', [result.recommendation.jobId])).rows[0];
    assert.equal(job.difficulty_snapshot, '어려움');
});

test('low scores lower difficulty while other users, other tags and give-ups are excluded', async (t) => {
    const { client, db, service } = await setup(t);
    for (let i = 0; i < 5; i += 1) {
        const id = await insertQuestion(client, userId);
        await client.query(`insert into question_attempts (user_id, question_id, submitted_answer, is_correct, solve_time_seconds, idempotency_key)
            values ($1, $2, $3, $4, 5, $5)`, [userId, id, i < 2 ? 'LIFO' : 'FIFO', i < 2, `attempt-${i}`]);
    }
    const extra = await insertQuestion(client, userId, false);
    await client.query("insert into question_tags (question_id, tag) values ($1, 'other')", [extra]);
    await client.query(`insert into question_attempts (user_id, question_id, submitted_answer, is_correct, solve_time_seconds, idempotency_key)
        values ($1, $2, 'LIFO', true, 5, 'unrelated'), ($3, $2, 'LIFO', true, 5, 'other-user')`, [userId, extra, otherId]);
    const giveUpId = await insertQuestion(client, userId);
    const questionService = createQuestionService(createQuestionRepository(db));
    const giveup = { requestId: randomUUID(), questionId: giveUpId, giveUp: true, submittedAnswer: null, solveTime: 5 };
    const first = await questionService.createAttempt(userId, giveup);
    const replay = await questionService.createAttempt(userId, giveup);
    assert.equal(first.status, 'created');
    assert.equal(replay.status, 'replayed');
    assert.equal(first.attempt.giveUp, true);
    assert.equal(first.attempt.submittedAnswer, null);
    assert.equal(first.attempt.correctAnswer, 'LIFO');
    const history = await createRecommendationRepository(db).recentResults(userId, ['stack']);
    assert.equal(history.length, 5);
    assert.equal(history.filter(Boolean).length, 2);
    const result = await service.create(userId, input());
    assert.equal(result.recommendation.status, 'queued');
    const job = (await client.query('select difficulty_snapshot from question_generation_jobs where id = $1', [result.recommendation.jobId])).rows[0];
    assert.equal(job.difficulty_snapshot, '쉬움');
});

test('challenge percentage selects an upper question, falls back to base and skips custom difficulty', async (t) => {
    const { client, service } = await setup(t);
    const hard = await insertQuestion(client, null, true, '어려움');
    const disabled = await service.create(userId, { ...input(), challengePercent: 0 });
    assert.equal(disabled.recommendation.status, 'queued');
    const first = await service.create(userId, { ...input(), challengePercent: 100 });
    assert.equal(first.recommendation.question.id, hard);
    const next = await service.create(userId, { ...input(), challengePercent: 100 });
    assert.equal(next.recommendation.status, 'queued');
    const job = (await client.query('select difficulty_snapshot from question_generation_jobs where id = $1', [next.recommendation.jobId])).rows[0];
    assert.equal(job.difficulty_snapshot, '보통');
    const custom = await service.create(userId, { ...input(), difficulty: '커스텀', customDifficulty: '입문', challengePercent: 100 });
    const customJob = (await client.query('select difficulty_snapshot from question_generation_jobs where id = $1', [custom.recommendation.jobId])).rows[0];
    assert.equal(customJob.difficulty_snapshot, '커스텀');
});

test('give-up endpoint records an idempotent explicit outcome and rejects conflicting answers', async (t) => {
    const { client, db } = await setup(t);
    const id = await insertQuestion(client, userId);
    const app = buildApp({
        logger: false,
        authService: { async authenticate() { return { userId, role: 'user' }; } },
        userService: {},
        questionService: createQuestionService(createQuestionRepository(db), undefined, 25),
    });
    t.after(() => app.close());
    const headers = { authorization: 'Bearer owner' };
    const payload = { requestId: randomUUID(), questionId: id, giveUp: true, submittedAnswer: null, solveTime: 5 };
    const created = await app.inject({ method: 'POST', url: '/v1/question-attempts', headers, payload });
    assert.equal(created.statusCode, 201, created.body);
    assert.equal(created.json().giveUp, true);
    assert.equal(created.json().correctAnswer, 'LIFO');
    const replay = await app.inject({ method: 'POST', url: '/v1/question-attempts', headers, payload });
    assert.equal(replay.statusCode, 200);
    assert.equal(replay.json().id, created.json().id);
    const invalid = await app.inject({ method: 'POST', url: '/v1/question-attempts', headers, payload: { ...payload, requestId: randomUUID(), submittedAnswer: 'LIFO' } });
    assert.equal(invalid.statusCode, 400);
    assert.equal((await client.query('select count(*)::int as n from question_reward_claims')).rows[0].n, 0);
});
