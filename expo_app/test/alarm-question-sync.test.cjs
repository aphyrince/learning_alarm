const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/features/alarm/hooks/useAlarmStore.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
let sequence = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}`;

// 상대 경로로 불러오는 순수 유틸은 실제 소스를 컴파일해 쓴다.
function loadUtil(name) {
    const file = fs.readFileSync(path.join(__dirname, `../src/features/alarm/utils/${name}.ts`), 'utf8');
    const output = ts.transpileModule(file, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const module = { exports: {} };
    vm.runInNewContext(output, {
        module, exports: module.exports,
        require: (dependency) => loadUtil(dependency.replace('./', '')),
    });
    return module.exports;
}

function loadStore() {
    let state;
    let persistOptions;
    const set = (update) => {
        const patch = typeof update === 'function' ? update(state) : update;
        state = { ...state, ...patch };
    };
    const create = () => (creator) => {
        state = creator(set, () => state, {});
        const hook = () => state;
        hook.getState = () => state;
        return hook;
    };
    const persist = (creator, options) => {
        persistOptions = options;
        return creator;
    };
    const module = { exports: {} };
    vm.runInNewContext(compiled, {
        module, exports: module.exports,
        require(name) {
            if (name === 'expo-crypto') return { randomUUID: uuid };
            if (name === 'zustand') return { create };
            if (name === 'zustand/middleware') return { persist };
            if (name === '@/lib/storage/deviceStorage') return { __esModule: true, default: {} };
            if (name.startsWith('../utils/')) return loadUtil(name.replace('../utils/', ''));
            throw new Error(`Unexpected dependency ${name}`);
        },
    });
    return {
        store: module.exports.useAlarmStore,
        selectPendingQuestionSync: module.exports.selectPendingQuestionSync,
        getPersistOptions: () => persistOptions,
    };
}

test('missing-user pending-sync selector returns the same snapshot object', () => {
    const { selectPendingQuestionSync } = loadStore();
    const state = { pendingQuestionSyncByUser: {} };

    assert.equal(
        selectPendingQuestionSync(state, 'missing'),
        selectPendingQuestionSync(state, 'missing'),
    );
});

test('alarm changes enqueue stable, per-alarm preparation sync work and persist it', () => {
    const { store, getPersistOptions } = loadStore();
    const input = {
        time: '07:00', repeatDays: [], isEnabled: true,
        studyPrompt: '영어', difficulty: '보통', challengePercent: 0,
    };
    const alarm = store.getState().addAlarm('user', input);
    const created = store.getState().pendingQuestionSyncByUser.user[alarm.id];
    assert.equal(created.action, 'prepare');
    assert.equal(created.alarm.id, alarm.id);

    store.getState().updateAlarm('user', alarm.id, { studyPrompt: '한국사' });
    const edited = store.getState().pendingQuestionSyncByUser.user[alarm.id];
    assert.equal(edited.action, 'prepare');
    assert.notEqual(edited.requestId, created.requestId);
    assert.equal(edited.alarm.studyPrompt, '한국사');
    store.getState().retryQuestionSync('user', alarm.id, created.requestId);
    assert.equal(store.getState().pendingQuestionSyncByUser.user[alarm.id].requestId, edited.requestId);
    store.getState().retryQuestionSync('user', alarm.id, edited.requestId);
    const retry = store.getState().pendingQuestionSyncByUser.user[alarm.id];
    assert.notEqual(retry.requestId, edited.requestId);
    assert.equal(retry.alarm.studyPrompt, '한국사');

    store.getState().toggleAlarm('user', alarm.id);
    const disabled = store.getState().pendingQuestionSyncByUser.user[alarm.id];
    assert.equal(disabled.action, 'cancel');
    assert.equal(disabled.reason, 'disabled');

    store.getState().clearQuestionSync('user', alarm.id, edited.requestId);
    assert.equal(store.getState().pendingQuestionSyncByUser.user[alarm.id].requestId, disabled.requestId);
    store.getState().removeAlarm('user', alarm.id);
    assert.equal(store.getState().pendingQuestionSyncByUser.user[alarm.id].reason, 'deleted');

    const persisted = getPersistOptions().partialize(store.getState());
    assert.ok(persisted.pendingQuestionSyncByUser.user[alarm.id]);
});

test('one-shot alarm auto-disable preserves its already prepared question', () => {
    const { store } = loadStore();
    const alarm = store.getState().addAlarm('user', {
        time: '07:00', repeatDays: [], isEnabled: true, studyPrompt: '영어', difficulty: '보통',
    });
    store.getState().clearQuestionSync('user', alarm.id,
        store.getState().pendingQuestionSyncByUser.user[alarm.id].requestId);
    store.getState().disableFiredOneShot('user', alarm.id);
    assert.equal(store.getState().alarmsByUser.user[0].isEnabled, false);
    assert.equal(store.getState().pendingQuestionSyncByUser.user[alarm.id], undefined);
});
