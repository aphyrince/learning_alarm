import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { buildApp } from '../dist/application.js';
import { HttpError } from '../dist/lib/http-error.js';
import { createGenerationJobRepository } from '../dist/modules/generation-jobs/repository.js';
import { createGenerationJobService } from '../dist/modules/generation-jobs/service.js';
import { createPreparationPayments } from '../dist/modules/recommendations/preparation-payments.js';
import { createPreparationService } from '../dist/modules/recommendations/preparations.js';
import { createRecommendationRepository } from '../dist/modules/recommendations/repository.js';
import { createRecommendationService } from '../dist/modules/recommendations/service.js';
import {
    createExpoPushSender,
    createPushRepository,
    createPushService,
} from '../dist/modules/push/push.js';

const tokenA = 'ExponentPushToken[device-a]';
const tokenB = 'ExponentPushToken[device-b]';

async function database(t) {
    const client = new PGlite();
    t.after(() => client.close());
    const directory = new URL('../drizzle/', import.meta.url);
    for (const file of (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort()) {
        await client.exec(await readFile(new URL(file, directory), 'utf8'));
    }
    const addUser = async () => {
        const id = randomUUID();
        await client.query('insert into users (id, name, normalized_name) values ($1, $2, $3)', [id, id, id]);
        return id;
    };
    return { client, db: drizzle(client), addUser };
}

test('push tokens move to the latest account and only their owner can remove them', async (t) => {
    const { client, db, addUser } = await database(t);
    const [me, other] = [await addUser(), await addUser()];
    const repository = createPushRepository(db);
    await repository.register(other, { token: tokenA, platform: 'ios', locale: 'en' });
    await repository.register(me, { token: tokenA, platform: 'android', locale: 'ja' });
    assert.deepEqual(await repository.tokensOf(me), [{ token: tokenA, locale: 'ja' }]);
    assert.deepEqual(await repository.tokensOf(other), []);

    await repository.remove(other, tokenA);
    assert.equal((await client.query('select count(*)::int as count from push_tokens')).rows[0].count, 1);
    await repository.remove(me, tokenA);
    assert.equal((await client.query('select count(*)::int as count from push_tokens')).rows[0].count, 0);
});

test('queued preparation is generated after the response and pushes once to every device', async (t) => {
    const { client, db, addUser } = await database(t);
    const userId = await addUser();
    await client.query('insert into coin_accounts (user_id, balance) values ($1, 4)', [userId]);
    const pushRepository = createPushRepository(db);
    await pushRepository.register(userId, { token: tokenA, platform: 'ios', locale: 'en' });
    await pushRepository.register(userId, { token: tokenB, platform: 'android', locale: 'ko' });

    const sent = [];
    const push = createPushService(pushRepository, async (messages) => {
        sent.push(...messages);
        // 두 번째 기기는 앱이 지워진 것으로 응답한다.
        return messages.map((message) => (message.to === tokenB ? 'invalid' : 'ok'));
    });
    const worker = createGenerationJobService({
        repository: createGenerationJobRepository(db),
        jobTtlHours: 24,
        aiClient: {
            async generate(job) {
                return {
                    question: {
                        topic: '자료구조',
                        prompt: job.studyPrompt,
                        question: '스택에서 가장 먼저 꺼내는 값은 무엇인가요?',
                        selections: ['처음 넣은 값', '마지막에 넣은 값'],
                        answer: '마지막에 넣은 값',
                        explanation: '스택은 후입선출 구조입니다.',
                        difficulty: job.difficulty,
                    },
                    generationAttempts: 1,
                    providerUsage: [],
                };
            },
        },
    });
    const background = [];
    const service = createPreparationService(
        createPreparationPayments(db),
        createRecommendationService({
            repository: createRecommendationRepository(db),
            aiClient: { async tags() { return ['stack']; }, async match() { return null; } },
            jobTtlHours: 24,
        }),
        {
            processQueuedJob: worker.processJob,
            runInBackground: (task) => background.push(task),
            onReady: push.notifyPreparationReady,
        },
    );
    const localAlarmId = randomUUID();
    const created = await service.create(userId, {
        localAlarmId, requestId: randomUUID(), studyPrompt: '스택', difficulty: '보통', challengePercent: 0,
    });
    assert.equal(created.status, 'pending');
    assert.equal(background.length, 1);
    assert.equal(sent.length, 0);

    // 앱이 묻지 않아도 응답 뒤의 작업이 문제를 만들고 알린다.
    await background[0]();
    assert.deepEqual(
        sent.map(({ to, title, data }) => ({ to, title, data })),
        [
            { to: tokenA, title: 'Question ready', data: { type: 'preparation_ready', preparationId: created.preparationId, localAlarmId } },
            { to: tokenB, title: '문제 준비 완료', data: { type: 'preparation_ready', preparationId: created.preparationId, localAlarmId } },
        ],
    );
    assert.deepEqual(await pushRepository.tokensOf(userId), [{ token: tokenA, locale: 'en' }]);

    // 앱이 나중에 상태를 물어도 같은 준비 완료를 다시 보내지 않는다.
    const polled = await service.get(userId, localAlarmId);
    assert.equal(polled.status, 'ready');
    assert.equal(sent.length, 2);
});

test('a failing push never breaks the preparation response', async (t) => {
    const { client, db, addUser } = await database(t);
    const userId = await addUser();
    await client.query('insert into coin_accounts (user_id, balance) values ($1, 2)', [userId]);
    const questionId = randomUUID();
    await client.query(`insert into questions (id, owner_user_id, topic, prompt, question, selections, answer, explanation, difficulty)
        values ($1, $2, '자료구조', '스택', '스택은 어떤 순서인가?', '["LIFO","FIFO"]', 'LIFO', '후입선출', '보통')`, [questionId, userId]);
    await client.query("insert into question_tags (question_id, tag) values ($1, 'stack')", [questionId]);
    await createPushRepository(db).register(userId, { token: tokenA, platform: 'ios', locale: 'ko' });
    const original = console.error;
    console.error = () => {};
    t.after(() => { console.error = original; });
    const service = createPreparationService(
        createPreparationPayments(db),
        createRecommendationService({
            repository: createRecommendationRepository(db),
            aiClient: { async tags() { return ['stack']; }, async match(_input, candidates) { return candidates[0]?.id ?? null; } },
            jobTtlHours: 24,
        }),
        {
            onReady: createPushService(createPushRepository(db), async () => {
                throw new Error('push down');
            }).notifyPreparationReady,
        },
    );
    const ready = await service.create(userId, {
        localAlarmId: randomUUID(), requestId: randomUUID(), studyPrompt: '스택', difficulty: '보통', challengePercent: 0,
    });
    assert.equal(ready.status, 'ready');
});

test('Expo sender batches messages and reports unregistered devices', async () => {
    const calls = [];
    const sender = createExpoPushSender({
        accessToken: 'expo-access',
        fetch: async (url, init) => {
            const batch = JSON.parse(init.body);
            calls.push({ url, size: batch.length, authorization: init.headers.authorization });
            return new Response(JSON.stringify({
                data: batch.map((message) => message.to.endsWith('[gone]')
                    ? { status: 'error', details: { error: 'DeviceNotRegistered' } }
                    : { status: 'ok', id: randomUUID() }),
            }), { status: 200 });
        },
    });
    const messages = Array.from({ length: 101 }, (_, index) => ({
        to: index === 100 ? 'ExponentPushToken[gone]' : `ExponentPushToken[${index}]`,
        title: 't', body: 'b', data: {},
    }));
    const results = await sender(messages);
    assert.deepEqual(calls.map(({ size }) => size), [100, 1]);
    assert.equal(calls[0].url, 'https://exp.host/--/api/v2/push/send');
    assert.equal(calls[0].authorization, 'Bearer expo-access');
    assert.equal(results.filter((result) => result === 'ok').length, 100);
    assert.equal(results[100], 'invalid');
});

test('push token routes require a signed-in user and a valid Expo token', async (t) => {
    const calls = [];
    const userId = randomUUID();
    const app = buildApp({
        logger: false,
        userService: {},
        authService: {
            async authenticate(token) {
                if (token !== 'valid') throw new HttpError(401, 'INVALID_SESSION', 'Invalid session.');
                return { userId, role: 'user' };
            },
        },
        pushService: {
            async register(id, input) { calls.push(['register', id, input]); },
            async remove(id, token) { calls.push(['remove', id, token]); },
        },
    });
    t.after(() => app.close());
    const headers = { authorization: 'Bearer valid' };

    assert.equal((await app.inject({ method: 'PUT', url: '/v1/push-tokens', payload: { token: tokenA, platform: 'ios' } })).statusCode, 401);
    assert.equal((await app.inject({ method: 'PUT', url: '/v1/push-tokens', headers, payload: { token: 'not-a-token', platform: 'ios' } })).statusCode, 400);
    assert.equal((await app.inject({ method: 'PUT', url: '/v1/push-tokens', headers, payload: { token: tokenA, platform: 'ios', locale: 'en' } })).statusCode, 204);
    assert.equal((await app.inject({ method: 'DELETE', url: '/v1/push-tokens', headers, payload: { token: tokenA } })).statusCode, 204);
    assert.deepEqual(calls, [
        ['register', userId, { token: tokenA, platform: 'ios', locale: 'en' }],
        ['remove', userId, tokenA],
    ]);
});
