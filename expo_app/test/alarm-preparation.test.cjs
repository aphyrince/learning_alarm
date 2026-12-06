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

test('12-hour wheel values convert to and from 24-hour time', () => {
    const time = loadUtil('time');
    assert.deepEqual([time.to12Hour(0), time.to12Hour(12), time.to12Hour(13), time.to12Hour(23)].map((v) => `${v.period}${v.hour}`),
        ['오전12', '오후12', '오후1', '오후11']);
    for (let hour = 0; hour < 24; hour++) {
        const { period, hour: h12 } = time.to12Hour(hour);
        assert.equal(time.from12Hour(period, h12), hour);
    }
});

test('alarms can be moved one step at a time and sorted by time', () => {
    const store = loadStore();
    const add = (time) => store.getState().addAlarm('u', { ...base, time, prepareTiming: 'none' }).id;
    const [late, early, mid] = [add('20:00'), add('06:00'), add('12:00')];
    const order = () => Array.from(store.getState().alarmsByUser.u, (alarm) => alarm.id);

    store.getState().moveAlarm('u', late, -1);
    assert.deepEqual(order(), [late, early, mid]);
    store.getState().moveAlarm('u', late, 1);
    assert.deepEqual(order(), [early, late, mid]);
    store.getState().moveAlarm('u', mid, 1);
    assert.deepEqual(order(), [early, late, mid]);
    store.getState().sortAlarmsByTime('u');
    assert.deepEqual(order(), [early, mid, late]);
});

test('re-enabling an alarm with unchanged settings can reuse the held question', () => {
    const store = loadStore();
    const alarm = store.getState().addAlarm('u', alarmAt(5, { prepareTiming: 'after_solve' }));
    const pendingOf = () => store.getState().pendingQuestionSyncByUser.u[alarm.id];
    const current = () => store.getState().alarmsByUser.u[0];

    store.getState().toggleAlarm('u', alarm.id);
    assert.equal(pendingOf().action, 'cancel');
    assert.equal(pendingOf().reason, 'disabled');
    store.getState().markHeldPreparation('u', alarm.id, utils.settingsKeyOf(current()));
    assert.equal(store.getState().heldPreparationByUser.u[alarm.id], utils.settingsKeyOf(current()));

    store.getState().toggleAlarm('u', alarm.id, { resumeHeld: true });
    assert.equal(pendingOf().action, 'resume');
    assert.equal(pendingOf().alarm.id, alarm.id);
    assert.equal(store.getState().heldPreparationByUser.u[alarm.id], undefined);

    // 새 문제를 고르면 일반 준비 요청이 된다.
    store.getState().toggleAlarm('u', alarm.id);
    store.getState().markHeldPreparation('u', alarm.id, utils.settingsKeyOf(current()));
    store.getState().toggleAlarm('u', alarm.id);
    assert.equal(pendingOf().action, 'prepare');
});

test('changing the topic, difficulty or custom difficulty makes the held key stale', () => {
    const store = loadStore();
    const alarm = store.getState().addAlarm('u', alarmAt(5, { prepareTiming: 'none', difficulty: '커스텀', customDifficulty: '쉬운 편' }));
    const current = () => store.getState().alarmsByUser.u[0];
    store.getState().markHeldPreparation('u', alarm.id, utils.settingsKeyOf(current()));

    store.getState().updateAlarm('u', alarm.id, { customDifficulty: '어려운 편' });
    assert.equal(store.getState().pendingQuestionSyncByUser.u[alarm.id].reason, 'settings_changed');
    assert.equal(store.getState().heldPreparationByUser.u[alarm.id], undefined);
    assert.notEqual(utils.settingsKeyOf(current()), utils.settingsKeyOf({ ...current(), customDifficulty: '쉬운 편' }));
    // 커스텀이 아니면 남아 있는 설명은 설정에 영향을 주지 않는다.
    assert.equal(
        utils.settingsKeyOf({ ...current(), difficulty: '보통', customDifficulty: 'a' }),
        utils.settingsKeyOf({ ...current(), difficulty: '보통', customDifficulty: 'b' }),
    );
});

test('sync resumes a held question without paying again and falls back to a new preparation', async () => {
    const code = compile('hooks/useAlarmNotificationSync.ts');
    for (const resumed of [true, false]) {
        const calls = [];
        const alarm = { ...base, id: 'a', userId: 'user', time: '07:00' };
        const state = {
            alarmsByUser: { user: [alarm] },
            pendingQuestionSyncByUser: { user: { a: { requestId: 'r', action: 'resume', alarm } } },
            clearQuestionSync: () => calls.push('clear'),
            retryQuestionSync() {}, failQuestionSync() {}, enqueueDuePreparations() {},
        };
        const useAlarmStore = (selector) => selector(state);
        useAlarmStore.getState = () => state;
        const dependencies = {
            react: { useEffect: (fn) => { fn(); }, useRef: (value) => ({ current: value }), useState: (value) => [value, () => {}] },
            'react-native': { Alert: { alert() {} }, AppState: { addEventListener: () => ({ remove() {} }) }, Linking: {}, Platform: { OS: 'ios' } },
            '../../../../modules/alarm-module/src': { usesNativeAlarm: () => false },
            '@/features/user/hooks/useUser': { useUser: () => ({ data: { id: 'user' }, isPending: false }) },
            '@/features/settings/hooks/useSettingStore': { useSettingStore: (selector) => selector({ notificationsEnabled: true }) },
            './useAlarmStore': { useAlarmStore, selectPendingQuestionSync: (item, userId) => item.pendingQuestionSyncByUser[userId] },
            './useAlarmStoreHydrated': { useAlarmStoreHydrated: () => true },
            '../utils/preparation': utils,
            '@/lib/api/request': { ApiError: class ApiError extends Error {} },
            '@/features/user/api/session/session': { readSession: async () => null, withSessionLock: async (fn) => fn() },
            '@/features/question/api/recommendations': {
                resumeQuestionPreparation: async () => { calls.push('resume'); return { resumed }; },
                queueQuestionPreparation: async () => { calls.push('prepare'); return { status: 'ready' }; },
                cancelQuestionPreparation: async () => ({ cancelled: true }),
            },
            '../notifications/scheduler': { setupNotifications: async () => {}, ensureNotificationPermission: async () => false },
        };
        const module = { exports: {} };
        vm.runInNewContext(code, {
            module, exports: module.exports, console: { error() {} }, setInterval: () => 0, clearInterval() {},
            require: (name) => dependencies[name] ?? (() => { throw new Error(`Unexpected dependency ${name}`); })(),
        });
        module.exports.useAlarmNotificationSync();
        await new Promise((resolve) => setImmediate(resolve));
        assert.deepEqual(calls, resumed ? ['resume', 'clear'] : ['resume', 'prepare', 'clear']);
    }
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
