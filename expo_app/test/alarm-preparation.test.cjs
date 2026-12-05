const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const alarmDir = path.join(__dirname, '../src/features/alarm');
const options = { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true };
const compile = (file) => ts.transpileModule(fs.readFileSync(path.join(alarmDir, file), 'utf8'), { compilerOptions: options }).outputText;

function run(file, resolve) {
    const module = { exports: {} };
    vm.runInNewContext(compile(file), { module, exports: module.exports, require: resolve });
    return module.exports;
}

const loadUtil = (name) => run(`utils/${name}.ts`, (dependency) => loadUtil(dependency.replace('./', '')));
const utils = loadUtil('preparation');

let sequence = 0;
function loadStore() {
    let state;
    const set = (update) => {
        state = { ...state, ...(typeof update === 'function' ? update(state) : update) };
    };
    const exported = run('hooks/useAlarmStore.ts', (name) => {
        if (name === 'expo-crypto') return { randomUUID: () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}` };
        if (name === 'zustand') return { create: () => (creator) => { state = creator(set, () => state, {}); return { getState: () => state }; } };
        if (name === 'zustand/middleware') return { persist: (creator) => creator };
        if (name === '@/lib/storage/deviceStorage') return { default: {} };
        if (name.startsWith('../utils/')) return loadUtil(name.replace('../utils/', ''));
        throw new Error(`Unexpected dependency ${name}`);
    });
    return exported.useAlarmStore;
}

const hhmm = (date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
const base = { repeatDays: [], isEnabled: true, studyPrompt: '영어', difficulty: '보통', challengePercent: 0 };
const alarmAt = (hoursFromNow, extra) => ({ ...base, time: hhmm(new Date(Date.now() + hoursFromNow * 3_600_000)), ...extra });

test('prepare plan follows the timing setting', () => {
    const now = new Date(2026, 0, 5, 5, 0);
    const alarm = { ...base, id: 'a', userId: 'u', time: '07:00' };
    assert.equal(utils.preparePlan(alarm, now), 'now');
    assert.equal(utils.preparePlan({ ...alarm, prepareTiming: 'none' }, now), 'never');
    assert.equal(utils.preparePlan({ ...alarm, prepareTiming: 'before_alarm', prepareHoursBefore: 3 }, now), 'now');
    assert.equal(utils.preparePlan({ ...alarm, prepareTiming: 'before_alarm', prepareHoursBefore: 1 }, now), 'later');
    assert.equal(utils.prepareHoursOf({ prepareTiming: 'before_alarm', prepareHoursBefore: 0 }), 1);
});

test('new alarms request a question only when the timing says so', () => {
    const store = loadStore();
    const pendingOf = (id) => store.getState().pendingQuestionSyncByUser.u?.[id];

    const immediate = store.getState().addAlarm('u', alarmAt(5, { prepareTiming: 'after_solve' }));
    assert.equal(pendingOf(immediate.id).action, 'prepare');

    const manual = store.getState().addAlarm('u', alarmAt(5, { prepareTiming: 'none' }));
    assert.equal(pendingOf(manual.id), undefined);

    const early = store.getState().addAlarm('u', alarmAt(5, { prepareTiming: 'before_alarm', prepareHoursBefore: 1 }));
    assert.equal(pendingOf(early.id), undefined);

    const soon = store.getState().addAlarm('u', alarmAt(0.5, { prepareTiming: 'before_alarm', prepareHoursBefore: 1 }));
    assert.equal(pendingOf(soon.id).action, 'prepare');
});

test('before-alarm preparations are requested once when their time arrives', () => {
    const store = loadStore();
    const alarm = store.getState().addAlarm('u', { ...base, time: '07:00', prepareTiming: 'before_alarm', prepareHoursBefore: 2 });
    const pendingOf = () => store.getState().pendingQuestionSyncByUser.u?.[alarm.id];
    const at = (hour, minute) => new Date(2026, 0, 5, hour, minute).getTime();

    store.getState().enqueueDuePreparations('u', at(4, 59));
    assert.equal(pendingOf(), undefined);

    store.getState().enqueueDuePreparations('u', at(5, 0));
    const requested = pendingOf();
    assert.equal(requested.action, 'prepare');

    // 처리가 끝난 뒤 같은 알람 시각에 다시 요청하지 않는다.
    store.getState().clearQuestionSync('u', alarm.id, requested.requestId);
    store.getState().enqueueDuePreparations('u', at(5, 30));
    assert.equal(pendingOf(), undefined);

    // 다음 알람 시각이 되면 다시 요청한다.
    store.getState().enqueueDuePreparations('u', new Date(2026, 0, 6, 5, 0).getTime());
    assert.equal(pendingOf().action, 'prepare');
});

test('changing the topic discards a stale preparation when none is requested right away', () => {
    const store = loadStore();
    const alarm = store.getState().addAlarm('u', alarmAt(5, { prepareTiming: 'none' }));
    store.getState().updateAlarm('u', alarm.id, { studyPrompt: '한국사' });
    const pending = store.getState().pendingQuestionSyncByUser.u[alarm.id];
    assert.deepEqual([pending.action, pending.reason], ['cancel', 'settings_changed']);
});

test('editing only unrelated fields does not request or cancel a question', () => {
    const store = loadStore();
    const alarm = store.getState().addAlarm('u', alarmAt(5, { prepareTiming: 'none' }));
    store.getState().updateAlarm('u', alarm.id, { memo: '메모', prepareTiming: 'none' });
    assert.equal(store.getState().pendingQuestionSyncByUser.u?.[alarm.id], undefined);

    // 시점만 '문제 푼 직후'로 바꾸면 바로 요청한다.
    store.getState().updateAlarm('u', alarm.id, { prepareTiming: 'after_solve' });
    assert.equal(store.getState().pendingQuestionSyncByUser.u[alarm.id].action, 'prepare');
});

test('a prepare failure is recorded once and survives until the entry is replaced', () => {
    const store = loadStore();
    const alarm = store.getState().addAlarm('u', alarmAt(5));
    const { requestId } = store.getState().pendingQuestionSyncByUser.u[alarm.id];
    store.getState().failQuestionSync('u', alarm.id, requestId, 'balance');
    const failed = store.getState().pendingQuestionSyncByUser.u;
    assert.equal(failed[alarm.id].failure, 'balance');
    store.getState().failQuestionSync('u', alarm.id, requestId, 'balance');
    assert.equal(store.getState().pendingQuestionSyncByUser.u, failed);
    store.getState().failQuestionSync('u', alarm.id, 'stale', 'error');
    assert.equal(store.getState().pendingQuestionSyncByUser.u, failed);
    store.getState().retryQuestionSync('u', alarm.id, requestId, 'error');
    assert.equal(store.getState().pendingQuestionSyncByUser.u[alarm.id].failure, 'error');
});

test('alarm card badge reflects local and server preparation state', () => {
    const { describePreparation } = run('hooks/useAlarmPreparation.ts', (name) => {
        if (name === '../utils/preparation') return utils;
        if (name === './useAlarmStore') return { useAlarmStore: () => undefined };
        return {};
    });
    const alarm = { ...base, id: 'a', userId: 'u', time: '07:00' };
    const label = (...args) => describePreparation(...args)?.label;

    assert.equal(label({ ...alarm, isEnabled: false }, undefined, { status: 'ready' }), undefined);
    assert.equal(label(alarm, undefined, { status: 'ready' }), '준비 완료');
    assert.equal(label(alarm, undefined, { status: 'pending' }), '준비 중');
    assert.equal(label(alarm, undefined, { status: 'failed' }), '준비 실패');
    assert.equal(label(alarm, undefined, null), '준비 예정');
    assert.equal(label(alarm, undefined, undefined), '상태 확인 중');
    assert.equal(label({ ...alarm, prepareTiming: 'none' }, undefined, null), '자동 준비 안 함');
    assert.equal(label(alarm, { action: 'prepare' }, { status: 'ready' }), '준비 중');
    assert.equal(describePreparation(alarm, { action: 'prepare', failure: 'balance' }, null).detail, '코인이 부족해요');
    // 정리 대기 중인 이전 준비는 현재 상태로 보지 않는다.
    assert.equal(label(alarm, { action: 'cancel' }, { status: 'ready' }), '준비 예정');
});
