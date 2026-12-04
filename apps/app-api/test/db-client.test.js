import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabase } from '../dist/db/client.js';

test('loopback PostgreSQL URLs use the node-postgres pool and configured limits', async () => {
    const database = createDatabase({
        DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
        DATABASE_MAX_CONNECTIONS: 1,
        DATABASE_IDLE_TIMEOUT_MS: 10000,
        DATABASE_CONNECT_TIMEOUT_MS: 5000,
    });

    try {
        assert.equal(database.driver, 'postgres');
        assert.equal(database.pool.options.max, 1);
        assert.equal(database.pool.options.idleTimeoutMillis, 10000);
        assert.equal(database.pool.options.connectionTimeoutMillis, 5000);
        assert.ok(database.db);
    } finally {
        await database.pool.end();
    }
});

test('non-loopback PostgreSQL URLs continue to use the Neon serverless pool', async () => {
    const database = createDatabase({
        DATABASE_URL: 'postgresql://test:test@ep-example-pooler.region.aws.neon.tech/test?sslmode=require',
        DATABASE_MAX_CONNECTIONS: 2,
        DATABASE_IDLE_TIMEOUT_MS: 12000,
        DATABASE_CONNECT_TIMEOUT_MS: 6000,
    });

    try {
        assert.equal(database.driver, 'neon');
        assert.equal(database.pool.options.max, 2);
        assert.equal(database.pool.options.idleTimeoutMillis, 12000);
        assert.equal(database.pool.options.connectionTimeoutMillis, 6000);
    } finally {
        await database.pool.end();
    }
});
