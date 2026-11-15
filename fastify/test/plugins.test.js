import assert from 'node:assert/strict';
import { test, mock } from 'node:test';
import Fastify from 'fastify';
import mongoose from 'mongoose';
import { databasePlugin } from '../dist/plugins/database.js';
import { connectDB, disconnectDB } from '../dist/plugins/connectDB.js';

test('database plugin connects before readiness and disconnects on close', async () => {
    const connect = mock.method(mongoose, 'connect', async () => mongoose);
    const disconnect = mock.method(mongoose, 'disconnect', async () => {});
    const app = Fastify();
    try {
        app.register(databasePlugin, { uri: 'mongodb://localhost/test' });
        await app.ready();
        assert.deepEqual(connect.mock.calls[0].arguments, [
            'mongodb://localhost/test',
            { dbName: 'studyalarm1_dev', serverSelectionTimeoutMS: 10000, bufferCommands: false },
        ]);
        assert.equal(disconnect.mock.callCount(), 0);
        await app.close();
        assert.equal(disconnect.mock.callCount(), 1);
    } finally {
        connect.mock.restore();
        disconnect.mock.restore();
    }
});

test('connectDB reuses one connection, then reconnects after disconnect', async () => {
    const connect = mock.method(mongoose, 'connect', async () => mongoose);
    const disconnect = mock.method(mongoose, 'disconnect', async () => {});
    try {
        await Promise.all([connectDB('mongodb://localhost/test'), connectDB('mongodb://localhost/test')]);
        await connectDB('mongodb://localhost/test');
        assert.equal(connect.mock.callCount(), 1);
        await disconnectDB();
        await connectDB('mongodb://localhost/test');
        assert.equal(connect.mock.callCount(), 2);
    } finally {
        await disconnectDB();
        connect.mock.restore();
        disconnect.mock.restore();
    }
});

test('connectDB retries after a failed attempt', async () => {
    let attempts = 0;
    const connect = mock.method(mongoose, 'connect', async () => {
        if (++attempts === 1) throw new Error('connection failed');
        return mongoose;
    });
    const disconnect = mock.method(mongoose, 'disconnect', async () => {});
    try {
        await assert.rejects(connectDB('mongodb://localhost/test'));
        await connectDB('mongodb://localhost/test');
        assert.equal(connect.mock.callCount(), 2);
    } finally {
        await disconnectDB();
        connect.mock.restore();
        disconnect.mock.restore();
    }
});

test('database connection failure prevents readiness and cleans up', async () => {
    const failure = new Error('connection failed');
    const connect = mock.method(mongoose, 'connect', async () => { throw failure; });
    const disconnect = mock.method(mongoose, 'disconnect', async () => {});
    const app = Fastify();
    try {
        app.register(databasePlugin, { uri: 'mongodb://localhost/test' });
        await assert.rejects(app.ready(), failure);
        assert.equal(disconnect.mock.callCount(), 1);
        await app.close();
    } finally {
        connect.mock.restore();
        disconnect.mock.restore();
    }
});
