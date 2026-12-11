const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const zod = require('zod');

const source = fs.readFileSync(path.join(__dirname, '../src/features/execution/occurrences.ts'), 'utf8');
const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;

const first = '11111111-1111-4111-8111-111111111111';
const second = '22222222-2222-4222-8222-222222222222';
const generation = '33333333-3333-4333-8333-333333333333';
const submission = '44444444-4444-4444-8444-444444444444';
const alarm = { id: 'alarm', userId: 'user', studyPrompt: 'study', difficulty: '보통', challengePercent: 0 };
const question = {
    id: 'question', topic: 'topic', prompt: 'study', question: 'question?',
    selections: ['a', 'b'], difficulty: '보통', createdAt: new Date('2025-01-01T00:00:00Z'),
    answer: 'a', explanation: 'private',
};

function restart(storage) {
    const module = { exports: {} };
    vm.runInNewContext(code, {
        module, exports: module.exports, Date, JSON, Promise,
        require: (name) => {
            if (name === '@react-native-async-storage/async-storage') return { __esModule: true, default: storage };
            if (name === 'zod') return zod;
            throw new Error(`Unexpected dependency ${name}`);
        },
    });
    return module.exports;
}

function storage() {
    const data = new Map();
    return {
        data,
        getItem: async (key) => data.get(key) ?? null,
        setItem: async (key, value) => { data.set(key, value); },
    };
}

test('stopped and solving state survives restarts with stable generation request', async () => {
    const disk = storage();
    let app = restart(disk);
    await app.saveStopped(first, alarm, 100, generation, submission);
    app = restart(disk);
    assert.equal((await app.getOccurrence(first)).state, 'stopped');
    await app.beginSolving(first);
    app = restart(disk);
    const waiting = await app.getOccurrence(first);
    assert.equal(waiting.state, 'solving');
    assert.equal(waiting.generationRequestId, generation);
    await app.saveQuestion(first, question);
    await app.saveSelection(first, 'b');
    app = restart(disk);
    const restored = await app.getOccurrence(first);
    assert.equal(restored.question.id, 'question');
    assert.equal(restored.selected, 'b');
    assert.equal(restored.question.answer, undefined);
    assert.equal(restored.question.explanation, undefined);
});

test('lost submission response reuses the saved payload and key after restart', async () => {
    const disk = storage();
    let app = restart(disk);
    await app.saveStopped(first, alarm, 100, generation, submission);
    await app.beginSolving(first);
    await app.saveQuestion(first, question);
    const input = {
        questionId: 'question', submittedAnswer: 'a', solvedAt: '2025-01-01T00:01:00.000Z',
        solveTime: 30, requestId: submission,
    };
    await app.saveSubmission(first, input);
    const server = new Map();
    const submit = (body) => {
        const previous = server.get(body.requestId);
        if (previous && previous !== JSON.stringify(body)) throw new Error('conflicting replay');
        server.set(body.requestId, JSON.stringify(body));
    };
    submit(input);
    app = restart(disk);
    const restored = await app.getOccurrence(first);
    submit(restored.submission);
    assert.equal(server.size, 1);
    await app.saveSubmission(first, restored.submission);
    await assert.rejects(app.saveSubmission(first, { ...input, submittedAnswer: 'b' }), /different data/);
    await assert.rejects(app.completeOccurrence(first), /result has not been saved/);
    await app.saveScore(first, { isCorrect: true, correctAnswer: 'a', explanation: 'private' });
    await app.saveResult(first, {
        alarmId: alarm.id, question, result: 'correct', submittedAnswer: 'a', solveTime: 30, deducted: 0,
    });
    await app.completeOccurrence(first);
    app = restart(disk);
    assert.equal((await app.getOccurrence(first)).state, 'completed');
    await app.completeOccurrence(first);
});

test('paid preparation remains attached to a submission after restart', async () => {
    const disk = storage();
    let app = restart(disk);
    await app.saveStopped(first, alarm, 100, generation, submission);
    await app.replaceGenerationRequest(first, second);
    assert.equal((await app.getOccurrence(first)).generationRequestId, second);
    await app.beginSolving(first);
    await app.saveQuestion(first, question, first);
    await app.saveSubmission(first, {
        questionId: 'question', submittedAnswer: 'a', solvedAt: '2025-01-01T00:01:00.000Z',
        solveTime: 30, requestId: submission, preparationId: first,
    });
    app = restart(disk);
    const saved = await app.getOccurrence(first);
    assert.equal(saved.preparationId, first);
    assert.equal(saved.submission.preparationId, first);
});

test('submitted and result-saved stages recover without resubmitting', async () => {
    const disk = storage();
    let app = restart(disk);
    await app.saveStopped(first, alarm, 100, generation, submission);
    await app.beginSolving(first);
    await app.saveQuestion(first, question);
    await app.saveSubmission(first, {
        questionId: 'question', submittedAnswer: 'a', solvedAt: '2025-01-01T00:01:00.000Z',
        solveTime: 30, requestId: submission,
    });
    await app.saveScore(first, { isCorrect: true, correctAnswer: 'a', explanation: 'private' });
    app = restart(disk);
    assert.equal((await app.getOccurrence(first)).state, 'submitted');
    await app.saveResult(first, {
        alarmId: alarm.id, question, result: 'correct', submittedAnswer: 'a', solveTime: 30, deducted: 0,
    });
    app = restart(disk);
    const saved = await app.getOccurrence(first);
    assert.equal(saved.state, 'result_saved');
    assert.equal(app.restoreOutcome(saved).question.answer, 'a');
    await app.completeOccurrence(first);
    app = restart(disk);
    const complete = await app.getOccurrence(first);
    assert.equal(complete.state, 'completed');
    assert.equal(app.restoreOutcome(complete).question.explanation, 'private');
    await assert.rejects(app.saveSubmission(first, complete.submission), /not active/);
    await app.acknowledgeResult(first);
    await app.acknowledgeResult(first);
    app = restart(disk);
    assert.equal((await app.getOccurrence(first)).result, undefined);
    assert.ok((await app.getOccurrence(first)).resultViewedAt);
});

test('insufficient coins is terminal and legacy dismissed records migrate', async () => {
    const disk = storage();
    let app = restart(disk);
    await app.saveStopped(first, alarm, 100, generation, submission);
    await app.dismissOccurrence(first);
    app = restart(disk);
    assert.equal((await app.getOccurrence(first)).state, 'insufficient_coins');
    await assert.rejects(app.beginSolving(first), /not active/);
    const key = [...disk.data.keys()][0];
    const stored = JSON.parse(disk.data.get(key));
    stored[first].state = 'stopped';
    disk.data.set(key, JSON.stringify(stored));
    assert.equal((await app.getOccurrence(first)).state, 'insufficient_coins');
});

test('question preparation failure can cancel an occurrence and duplicate delivery cannot reopen it', async () => {
    const disk = storage();
    let app = restart(disk);
    await app.saveStopped(first, alarm, 100, generation, submission);
    await app.cancelOccurrence(first);
    app = restart(disk);
    const cancelled = await app.getOccurrence(first);
    assert.equal(cancelled.state, 'cancelled');
    assert.equal(cancelled.dismissed, true);
    await assert.rejects(app.beginSolving(first), /not active/);
    await app.saveRinging(first, alarm, 100, generation, submission);
    assert.equal((await app.getOccurrence(first)).state, 'cancelled');

    await app.saveStopped(second, alarm, 200, generation, submission);
    await app.beginSolving(second);
    await app.saveQuestion(second, question);
    await assert.rejects(app.cancelOccurrence(second), /without a question/);
});

test('a fallback notification is durable and duplicate delivery cannot reopen it', async () => {
    const disk = storage();
    let app = restart(disk);
    await app.saveRinging(first, alarm, 100, generation, submission);
    app = restart(disk);
    assert.equal((await app.getOccurrence(first)).state, 'ringing');
    await app.saveStopped(first, alarm, 100, generation, submission);
    await app.dismissOccurrence(first);
    await app.saveRinging(first, alarm, 100, generation, submission);
    app = restart(disk);
    assert.equal((await app.getOccurrence(first)).state, 'insufficient_coins');
});

test('two occurrences of one alarm remain separate and duplicate stop does not reset progress', async () => {
    const disk = storage();
    const app = restart(disk);
    await app.saveStopped(first, alarm, 100, generation, submission);
    await app.beginSolving(first);
    await app.saveStopped(second, alarm, 200, generation, submission);
    await app.saveStopped(first, alarm, 100, generation, submission);
    const records = await app.listOccurrences('user');
    assert.deepEqual(Array.from(records, (item) => [item.occurrenceId, item.state]), [
        [first, 'solving'], [second, 'stopped'],
    ]);
    assert.equal((await app.listOccurrences('other')).length, 0);
    await assert.rejects(app.saveStopped(first, { ...alarm, userId: 'other' }, 100, generation, submission), /different alarm or user/);
});

test('storage failure does not expose a successful stopped transition', async () => {
    const disk = storage();
    disk.setItem = async () => { throw new Error('disk failure'); };
    const app = restart(disk);
    await assert.rejects(app.saveStopped(first, alarm, 100, generation, submission), /disk failure/);
    assert.equal(await app.getOccurrence(first), undefined);
});
