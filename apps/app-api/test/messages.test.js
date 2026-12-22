import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { createMessageRepository, createMessageService } from '../dist/modules/messages/messages.js';

test('user messages are listed newest first and only for their recipient', async (t) => {
    const client = new PGlite();
    t.after(() => client.close());
    const directory = new URL('../drizzle/', import.meta.url);
    for (const file of (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort()) {
        await client.exec(await readFile(new URL(file, directory), 'utf8'));
    }
    const [me, other] = [randomUUID(), randomUUID()];
    for (const [id, name] of [[me, 'Me'], [other, 'Other']]) {
        await client.query('insert into users (id, name, normalized_name) values ($1, $2, $3)', [id, name, name.toLowerCase()]);
    }
    await client.query(
        `insert into user_messages (user_id, title, content, created_at) values
         ($1, 'old', 'old body', now() - interval '1 day'),
         ($1, 'new', 'new body', now()),
         ($2, 'other', 'not mine', now())`,
        [me, other],
    );
    await client.query(`insert into user_messages (user_id, title, content, deleted_at) values ($1, 'gone', 'deleted', now())`, [me]);

    const service = createMessageService(createMessageRepository(drizzle(client)));
    const messages = await service.list(me, 50, 0);
    assert.deepEqual(messages.map((message) => message.title), ['new', 'old']);
});
