import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';

const folder = fileURLToPath(new URL('../drizzle', import.meta.url));
const expected = ['pending_signups', 'push_tokens', 'user_messages'];

async function tables(client) {
    const { rows } = await client.query(
        'select tablename from pg_tables where tablename = any($1) order by tablename', [expected],
    );
    return rows.map((row) => row.tablename);
}

test('migrations build an empty database and can run again', async (t) => {
    const client = new PGlite();
    t.after(() => client.close());
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: folder });
    await migrate(db, { migrationsFolder: folder });
    assert.deepEqual(await tables(client), expected);
});

test('migrations recover a database where 0012 and 0013 were applied without being recorded', async (t) => {
    const client = new PGlite();
    const partial = await mkdtemp(join(tmpdir(), 'migrations-'));
    t.after(async () => {
        await client.close();
        await rm(partial, { recursive: true, force: true });
    });
    await cp(folder, partial, { recursive: true });
    const journalPath = join(partial, 'meta', '_journal.json');
    const journal = JSON.parse(await readFile(journalPath, 'utf8'));
    journal.entries = journal.entries.filter((entry) => entry.idx <= 10);
    await writeFile(journalPath, JSON.stringify(journal));

    const db = drizzle(client);
    await migrate(db, { migrationsFolder: partial });
    for (const name of ['0012_user_messages', '0013_push_tokens']) {
        await client.exec(await readFile(join(folder, `${name}.sql`), 'utf8'));
    }
    assert.deepEqual(await tables(client), ['push_tokens', 'user_messages']);

    await migrate(db, { migrationsFolder: folder });
    assert.deepEqual(await tables(client), expected);
});
