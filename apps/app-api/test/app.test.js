import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { z } from 'zod';
import { buildApp } from '../dist/application.js';

const app = buildApp({ logger: false, databaseCheck: async () => {} });
app.get('/invalid-test', async () => z.string().parse(42));

after(async () => {
    await app.close();
});

test('health and readiness endpoints report a healthy app', async () => {
    for (const url of ['/health', '/ready']) {
        const response = await app.inject({ method: 'GET', url });
        assert.equal(response.statusCode, 200);
        assert.deepEqual(response.json(), { status: 'ok' });
    }
});

test('App API exposes an OpenAPI document with versioned protected endpoints', async () => {
    const response = await app.inject({ method: 'GET', url: '/openapi.json' });
    const document = response.json();

    assert.equal(response.statusCode, 200);
    assert.equal(document.openapi, '3.0.3');
    assert.ok(document.paths['/v1/question-generation-jobs']);
    assert.ok(document.paths['/v1/question-attempts'].post.security);
    assert.equal(
        document.components.schemas.CreateAlarmRequest.properties.studyPrompt.maxLength,
        50,
    );
});

test('readiness fails closed if the database check is not configured or fails', async () => {
    const noDatabaseApp = buildApp({ logger: false });
    const noCheck = await noDatabaseApp.inject({ method: 'GET', url: '/ready' });
    assert.equal(noCheck.statusCode, 503);
    assert.deepEqual(noCheck.json(), { status: 'not_ready' });
    await noDatabaseApp.close();

    const failingDatabaseApp = buildApp({
        logger: false,
        databaseCheck: async () => {
            throw new Error('connection string must not be returned');
        },
    });
    const failed = await failingDatabaseApp.inject({ method: 'GET', url: '/ready' });
    assert.equal(failed.statusCode, 503);
    assert.deepEqual(failed.json(), { status: 'not_ready' });
    await failingDatabaseApp.close();
});

test('unknown routes use the common error response without leaking details', async () => {
    const response = await app.inject({ method: 'GET', url: '/does-not-exist' });
    const body = response.json();

    assert.equal(response.statusCode, 404);
    assert.equal(body.error.code, 'NOT_FOUND');
    assert.equal(body.error.message, 'Resource not found.');
    assert.equal(typeof body.error.requestId, 'string');
    assert.doesNotMatch(body.error.message, /does-not-exist/);
});

test('Zod errors return safe validation details in the common format', async () => {
    const response = await app.inject({ method: 'GET', url: '/invalid-test' });
    const body = response.json();

    assert.equal(response.statusCode, 400);
    assert.equal(body.error.code, 'INVALID_REQUEST');
    assert.equal(body.error.message, 'Request validation failed.');
    assert.equal(typeof body.error.requestId, 'string');
    assert.equal(body.error.details[0].code, 'invalid_type');
    assert.equal('input' in body.error.details[0], false);
});
