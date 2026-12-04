import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { PgDialect } from 'drizzle-orm/pg-core';
import { createGenerationJobRepository } from '../dist/modules/generation-jobs/repository.js';
import { createSingleRequestTransport, validateMigrations, validateTestDatabaseUrl } from '../scripts/q3c-safety.js';
import { createClaimedTestJob } from '../scripts/q3c-job.js';

test('database safety rejects missing, nonlocal, production, ambiguous and overridden URLs', () => {
    const good = 'postgresql://test:password@127.0.0.1:5432/study_alarm_test';
    assert.equal(validateTestDatabaseUrl(good).pathname, '/study_alarm_test');
    for (const url of [
        undefined, '', 'not-a-url', 'https://test@127.0.0.1/study_alarm_test',
        'postgresql://test@production.example/study_alarm_test',
        'postgresql://test@127.0.0.1/production',
        'postgresql://test@127.0.0.1:5433/study_alarm_test',
        'postgresql://test@127.0.0.1/study_alarm_test',
        `${good}?host=production.example`, `${good}#x`,
    ]) assert.throws(() => validateTestDatabaseUrl(url));
    assert.throws(() => validateTestDatabaseUrl(good, 'postgresql://test@localhost/study_alarm_test'));
    assert.throws(() => validateTestDatabaseUrl(good, 'postgresql://test@localhost/development?dbname=study_alarm_test'));
    assert.doesNotThrow(() => validateTestDatabaseUrl(good, 'postgresql://test@localhost/development'));
});

test('job creation and scoped claim complete before transaction commit', async () => {
    const events = [];
    const tx = {};
    const job = { id: 'test-job' };
    const repository = {
        async claimNext(now, staleAfter, id) {
            assert.equal(id, job.id);
            assert.ok(now > staleAfter);
            events.push('claim');
            return job;
        },
    };
    const db = {
        async transaction(callback) {
            events.push('begin');
            const result = await callback(tx);
            events.push('commit');
            return result;
        },
    };
    const result = await createClaimedTestJob(db, (input) => {
        assert.equal(input, tx);
        return repository;
    }, async (input) => {
        assert.equal(input, repository);
        events.push('create');
        return job.id;
    });
    assert.equal(result, job);
    assert.deepEqual(events, ['begin', 'create', 'claim', 'commit']);
});

test('a failed scoped claim aborts job creation instead of committing a queued job', async () => {
    let committed = false;
    const db = { async transaction(callback) {
        const result = await callback({});
        committed = true;
        return result;
    } };
    await assert.rejects(createClaimedTestJob(
        db, () => ({ claimNext: async () => null }), async () => 'test-job',
    ), /Test job claim failed/);
    assert.equal(committed, false);
});

test('migration safety requires exactly seven matching hashes and timestamps', () => {
    const files = Array.from({ length: 7 }, (_, i) => ({ hash: `hash${i}`, folderMillis: i }));
    const rows = files.map((item) => ({ hash: item.hash, created_at: String(item.folderMillis) }));
    assert.equal(validateMigrations(files, rows), true);
    assert.equal(validateMigrations(files, rows.slice(0, 6)), false);
    assert.equal(validateMigrations(files, [{ ...rows[0], hash: 'changed' }, ...rows.slice(1)]), false);
    assert.equal(validateMigrations(files, [{ ...rows[0], created_at: '9' }, ...rows.slice(1)]), false);
});

test('single request transport does not follow redirects or retry', async () => {
    let calls = 0;
    const transport = createSingleRequestTransport((url, options, callback) => {
        calls += 1;
        assert.equal(options.agent, false);
        assert.equal(url, 'https://test.invalid');
        const request = new EventEmitter();
        request.end = () => {
            const response = new PassThrough();
            response.statusCode = 302;
            response.headers = { location: 'https://other.invalid' };
            callback(response);
            response.end('redirect');
        };
        return request;
    });
    const result = await transport('https://test.invalid', { method: 'POST', headers: {}, body: '{}' });
    assert.equal(result.status, 302);
    assert.equal(calls, 1);
});

test('scoped worker adds the job ID to expiration, stale and claim filters', async () => {
    const conditions = [];
    const tx = {
        update() {
            return { set() { return { where(condition) { conditions.push(condition); return Promise.resolve(); } }; } };
        },
        select() {
            return { from() { return { where(condition) {
                conditions.push(condition);
                return { orderBy() { return { limit() { return { for() { return Promise.resolve([]); } }; } }; } };
            } }; } };
        },
    };
    const repo = createGenerationJobRepository({ transaction: (callback) => callback(tx) });
    const jobId = 'c0bf518a-17c8-418d-b2f6-d8015db30fc9';
    assert.equal(await repo.claimNext(new Date(), new Date(), jobId), null);
    assert.equal(conditions.length, 3);
    const dialect = new PgDialect();
    for (const condition of conditions) assert.ok(dialect.sqlToQuery(condition).params.includes(jobId));
});
