import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startLocalWorker } from '../dist/modules/generation-jobs/local-worker.js';

test('local worker never overlaps jobs and waits for an in-flight job on shutdown', async () => {
    let calls = 0;
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const stop = startLocalWorker(async () => {
        calls += 1;
        await gate;
        return null;
    }, (error) => { throw error; }, 1);
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(calls, 1);
    let stopped = false;
    const stopping = stop().then(() => { stopped = true; });
    await Promise.resolve();
    assert.equal(stopped, false);
    release();
    await stopping;
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(calls, 1);
});
