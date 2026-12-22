const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.join(__dirname, '../src/features/question');

function setup({ attempts = [], questions = [], storage = new Map() } = {}) {
    const calls = [];
    const server = { attempts, questions };
    const AsyncStorage = {
        getAllKeys: async () => [...storage.keys()],
        multiGet: async (keys) => keys.map((key) => [key, storage.get(key) ?? null]),
        multiSet: async (entries) => entries.forEach(([key, value]) => storage.set(key, value)),
        multiRemove: async (keys) => keys.forEach((key) => storage.delete(key)),
        getItem: async (key) => storage.get(key) ?? null,
        setItem: async (key, value) => void storage.set(key, value),
    };
    const page = (name) => async (limit, skip) => {
        calls.push(`${name}:${skip}`);
        return server[name].slice(skip, skip + limit);
    };
    const modules = {
        '@react-native-async-storage/async-storage': { __esModule: true, default: AsyncStorage },
        zustand: {
            create: () => (creator) => {
                let state = creator();
                return {
                    getState: () => state,
                    setState: (update) => { state = { ...state, ...update(state) }; },
                };
            },
        },
        './api/schemas': {
            parseQuestion: (value) => ({ ...value, createdAt: new Date(value.createdAt) }),
            parseAttempt: (value) => ({ ...value, solvedAt: new Date(value.solvedAt) }),
        },
        './api/attempts': { getAttempts: page('attempts') },
        './api/questions': { getQuestions: page('questions') },
    };
    const load = (file) => {
        const output = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
        }).outputText;
        const module = { exports: {} };
        vm.runInNewContext(output, { module, exports: module.exports, require: (name) => modules[name] });
        return module.exports;
    };
    modules['./records'] = load('records.ts');
    return { ...modules['./records'], ...load('syncRecords.ts'), calls, server, storage };
}

const question = (n) => ({ id: `q${n}`, question: `Q${n}`, createdAt: new Date(n) });
const attempt = (n, solvedAt = n, isCorrect = true) => ({
    id: `a${n}-${solvedAt}`, userId: 'u', questionId: `q${n}`, solvedAt: new Date(solvedAt), isCorrect,
});
const range = (count) => Array.from({ length: count }, (_, i) => count - i);
const recordsOf = (app) => app.useRecordStore.getState().recordsByUser.u;

test('only solved questions are stored, and they survive a restart', async () => {
    const app = setup({ attempts: [attempt(1)], questions: [question(2), question(1)] });
    await app.syncRecords('u');
    assert.deepEqual(Object.keys(recordsOf(app)), ['q1']);

    const restarted = setup({ storage: app.storage });
    await restarted.loadRecords('u');
    assert.equal(recordsOf(restarted).q1.attempt.solvedAt.getTime(), 1);
    assert.deepEqual(restarted.calls, []);
});

test('the newest attempt wins and other users are ignored', async () => {
    const app = setup();
    await app.saveRecords('u', [{ question: question(1), attempt: attempt(1, 20, false) }]);
    await app.saveRecords('u', [
        { question: question(1), attempt: attempt(1, 10) },
        { question: question(2), attempt: { ...attempt(2), userId: 'other' } },
    ]);
    assert.deepEqual(Object.keys(recordsOf(app)), ['q1']);
    assert.equal(recordsOf(app).q1.attempt.isCorrect, false);
});

test('the first sync reads every page, later syncs stop at known attempts', async () => {
    const app = setup({ attempts: range(120).map((n) => attempt(n)), questions: range(120).map(question) });
    await app.syncRecords('u');
    assert.equal(Object.keys(recordsOf(app)).length, 120);

    app.calls.length = 0;
    await app.syncRecords('u');
    assert.deepEqual(app.calls, ['attempts:0']);
});

test('an interrupted first sync still fetches the older attempts next time', async () => {
    const app = setup({ attempts: range(120).map((n) => attempt(n)), questions: range(120).map(question) });
    // 첫 쪽만 저장된 채로 끊긴 상태.
    await app.saveRecords('u', range(120).slice(0, 50).map((n) => ({ question: question(n), attempt: attempt(n) })));
    await app.syncRecords('u');
    assert.equal(Object.keys(recordsOf(app)).length, 120);
});

test('deleting the account removes only that user\'s records', async () => {
    const app = setup({ attempts: [attempt(1)], questions: [question(1)] });
    await app.syncRecords('u');
    await app.saveRecords('other', [{ question: question(1), attempt: { ...attempt(1), userId: 'other' } }]);
    await app.removeRecords('u');
    assert.equal(recordsOf(app), undefined);
    assert.deepEqual([...app.storage.keys()], ['LEARNING_ALARM_RECORD_V1:other:q1']);
});
