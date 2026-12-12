import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { buildApp } from '../dist/application.js';
import { HttpError } from '../dist/lib/http-error.js';
import { createAlarmService } from '../dist/modules/alarms/service.js';

function createMemoryAlarmRepository() {
    const alarms = new Map();
    return {
        async list(userId, limit, skip) {
            return [...alarms.values()]
                .filter((alarm) => alarm.userId === userId && !alarm.deletedAt)
                .sort((left, right) => left.createdAt - right.createdAt)
                .slice(skip, skip + limit);
        },
        async getById(userId, alarmId) {
            const alarm = alarms.get(alarmId);
            return alarm && alarm.userId === userId && !alarm.deletedAt ? alarm : null;
        },
        async create(userId, input) {
            const alarm = {
                id: randomUUID(),
                userId,
                ...input,
                timezone: 'Asia/Seoul',
                revision: 1,
                createdAt: new Date(),
                updatedAt: new Date(),
            };
            alarms.set(alarm.id, alarm);
            return alarm;
        },
        async update(userId, alarmId, input) {
            const alarm = alarms.get(alarmId);
            if (!alarm || alarm.userId !== userId || alarm.deletedAt) {
                return { status: 'not_found' };
            }
            if (input.revision !== undefined && input.revision !== alarm.revision) {
                return { status: 'conflict' };
            }
            const { revision, ...changes } = input;
            Object.assign(alarm, changes, {
                revision: alarm.revision + 1,
                updatedAt: new Date(),
            });
            return { status: 'updated', alarm };
        },
        async softDelete(userId, alarmId, now) {
            const alarm = alarms.get(alarmId);
            if (!alarm || alarm.userId !== userId || alarm.deletedAt) return false;
            alarm.deletedAt = now;
            alarm.isEnabled = false;
            alarm.revision += 1;
            return true;
        },
    };
}

test('alarm API validates input, enforces ownership, and supports revision-aware CRUD', async (t) => {
    const userId = randomUUID();
    const repository = createMemoryAlarmRepository();
    const app = buildApp({
        logger: false,
        authService: {
            async authenticate(token) {
                if (token !== 'owner-token') {
                    throw new HttpError(401, 'INVALID_SESSION', 'Invalid or expired session.');
                }
                return { userId, role: 'user' };
            },
        },
        userService: {
            async getById() {
                throw new HttpError(404, 'USER_NOT_FOUND', 'User not found.');
            },
            async deleteAccount() {},
        },
        alarmService: createAlarmService(repository),
    });
    t.after(() => app.close());

    const headers = { authorization: 'Bearer owner-token' };
    const invalid = await app.inject({
        method: 'POST',
        url: '/v1/alarms',
        headers,
        payload: {
            time: '24:00',
            repeatDays: [7],
            isEnabled: true,
            studyPrompt: '',
            difficulty: 'impossible',
        },
    });
    assert.equal(invalid.statusCode, 400);

    const created = await app.inject({
        method: 'POST',
        url: '/v1/alarms',
        headers,
        payload: {
            time: '07:30',
            repeatDays: [1, 3, 5],
            isEnabled: true,
            memo: 'Morning study',
            studyPrompt: 'English vocabulary',
            difficulty: '보통',
        },
    });
    assert.equal(created.statusCode, 201);
    const alarm = created.json();
    assert.equal(alarm.userId, userId);
    assert.deepEqual(alarm.repeatDays, [1, 3, 5]);
    assert.equal(alarm.time, '07:30');
    assert.equal(alarm.revision, 1);

    const list = await app.inject({
        method: 'GET',
        url: `/alarms?userId=${userId}&limit=10&skip=0`,
        headers,
    });
    assert.equal(list.statusCode, 200);
    assert.equal(list.json().length, 1);

    const foreignList = await app.inject({
        method: 'GET',
        url: `/alarms?userId=${randomUUID()}`,
        headers,
    });
    assert.equal(foreignList.statusCode, 404);

    const updated = await app.inject({
        method: 'PATCH',
        url: `/v1/alarms/${alarm.id}`,
        headers,
        payload: { revision: 1, memo: 'Updated memo', repeatDays: [] },
    });
    assert.equal(updated.statusCode, 200);
    assert.equal(updated.json().revision, 2);
    assert.equal(updated.json().memo, 'Updated memo');
    assert.deepEqual(updated.json().repeatDays, []);

    const staleUpdate = await app.inject({
        method: 'PATCH',
        url: `/v1/alarms/${alarm.id}`,
        headers,
        payload: { revision: 1, isEnabled: false },
    });
    assert.equal(staleUpdate.statusCode, 409);

    const deleted = await app.inject({
        method: 'DELETE',
        url: `/v1/alarms/${alarm.id}`,
        headers,
    });
    assert.equal(deleted.statusCode, 204);
    const hidden = await app.inject({
        method: 'GET',
        url: `/v1/alarms/${alarm.id}`,
        headers,
    });
    assert.equal(hidden.statusCode, 404);
    const emptyList = await app.inject({ method: 'GET', url: '/v1/alarms', headers });
    assert.deepEqual(emptyList.json(), []);
});
