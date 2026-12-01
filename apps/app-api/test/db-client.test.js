import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../dist/db/client.js';

test('Neon Drizzle client uses the validated serverless pool limits', async () => {
    const database = createDatabase({
        DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
        DATABASE_MAX_CONNECTIONS: 1,
        DATABASE_IDLE_TIMEOUT_MS: 10000,
        DATABASE_CONNECT_TIMEOUT_MS: 5000,
    });

    try {
        assert.equal(database.pool.options.max, 1);
        assert.equal(database.pool.options.idleTimeoutMillis, 10000);
        assert.equal(database.pool.options.connectionTimeoutMillis, 5000);
        assert.ok(database.db);
    } finally {
        await database.pool.end();
    }
});
