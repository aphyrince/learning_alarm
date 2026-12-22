const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/features/alarm/notifications/scheduler.ts'), 'utf8');
const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

const alarm = {
    id: 'a', time: '07:30', repeatDays: [1, 3], isEnabled: true,
    memo: 'study', studyPrompt: 'CS', difficulty: '보통',
};

function setup({ native = true, exactAlarm = true, syncFails = false } = {}) {
    const calls = [];
    const scheduled = new Set(['a', 'b']);
    const nativeModule = {
        getPermissions: async () => ({ supported: true, exactAlarm }),
        syncAlarms: async (alarms) => {
            if (syncFails) throw new Error('native sync failed');
            calls.push(['sync', JSON.parse(JSON.stringify(alarms))]);
        },
        cancelMissingAlarms: async (ids) => {
            calls.push(['cancelMissing', Array.from(ids)]);
            for (const id of scheduled) if (!ids.includes(id)) scheduled.delete(id);
        },
    };
    const notifications = {
        SchedulableTriggerInputTypes: { WEEKLY: 'weekly', DATE: 'date' },
        getAllScheduledNotificationsAsync: async () => [{ identifier: 'old:1' }],
        cancelScheduledNotificationAsync: async (id) => calls.push(['cancel', id]),
        dismissAllNotificationsAsync: async () => calls.push(['dismiss']),
        scheduleNotificationAsync: async (input) => calls.push(['schedule', input.identifier]),
    };
    const module = { exports: {} };
    const dependencies = {
        'react-native': { Platform: { OS: native ? 'android' : 'ios' } },
        'expo-notifications': notifications,
        '../../../../modules/alarm-module/src': {
            usesNativeAlarm: () => native,
            hasAlarmModule: () => native,
            getAlarmModule: () => nativeModule,
        },
        '@/lib/i18n': { t: (key) => key },
        './preparationNotices': { claimPreparationNotice: () => true },
        '../utils/sound': {
            soundSettingsOf: ({ soundType = 'alarm', soundVolume = 100, vibrationStrength = 100 }) =>
                ({ soundType, soundVolume, vibrationStrength }),
        },
        '../utils/time': {
            parseTime: () => ({ hour: 7, minute: 30 }),
            nextOccurrence: () => new Date('2030-01-01T07:30:00Z'),
            nextAlarmDate: () => new Date('2030-01-01T07:30:00Z'),
        },
    };
    vm.runInNewContext(js, {
        module, exports: module.exports,
        require: (name) => {
            if (!(name in dependencies)) throw new Error(`Unexpected dependency ${name}`);
            return dependencies[name];
        },
        Date, Set, Error,
    });
    return { scheduler: module.exports, calls, scheduled };
}

test('native sync migrates old notifications and schedules only enabled alarms', async () => {
    const { scheduler, calls } = setup();
    await scheduler.syncNotifications([alarm, { ...alarm, id: 'b', isEnabled: false }]);
    assert.deepEqual(calls, [
        ['sync', [{
            id: 'a', title: 'study', hour: 7, minute: 30, weekdays: [1, 3],
            soundType: 'alarm', soundVolume: 100, vibrationStrength: 100,
            labels: {
                channel: 'native.channel', ringing: 'native.ringing',
                audioError: 'native.audioError', solve: 'native.solve',
            },
        }]],
        ['cancel', 'old:1'],
    ]);
});

test('native sync forwards the sound and vibration settings of each alarm', async () => {
    const { scheduler, calls } = setup();
    await scheduler.syncNotifications([{ ...alarm, soundType: 'ringtone', soundVolume: 40, vibrationStrength: 0 }]);
    const [, payload] = calls[0];
    assert.deepEqual(
        [payload[0].soundType, payload[0].soundVolume, payload[0].vibrationStrength],
        ['ringtone', 40, 0],
    );
});

test('missing exact permission preserves existing fallback notifications', async () => {
    const { scheduler, calls } = setup({ exactAlarm: false });
    await assert.rejects(scheduler.syncNotifications([alarm]), /알람 권한/);
    assert.deepEqual(calls, []);
});

test('native scheduling failure does not cancel the old notifications', async () => {
    const { scheduler, calls } = setup({ syncFails: true });
    await assert.rejects(scheduler.syncNotifications([alarm]), /native sync failed/);
    assert.deepEqual(calls, []);
});

// 실제 ringing.ts를 네이티브 호출만 기록하는 대역과 함께 불러온다.
function loadRinging({ native = true, silencedAt } = {}) {
    const source = fs.readFileSync(path.join(__dirname, '../src/features/execution/ringing.ts'), 'utf8');
    const code = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const calls = [];
    const record = (name) => async (...args) => { calls.push([name, ...args.map((arg) => arg?.id ?? arg)]); };
    const dependencies = {
        'react-native': { Vibration: { vibrate() {}, cancel() {} } },
        '@/features/alarm/hooks/useAlarmStore': {
            useAlarmStore: { getState: () => ({ disableFiredOneShot: (_, id) => calls.push(['disable', id]) }) },
        },
        '@/features/alarm/notifications/scheduler': { postponeNags: record('postpone'), resetNags: record('reset') },
        '@/features/alarm/utils/sound': { soundSettingsOf: () => 'sound' },
        '../../../modules/alarm-module/src': {
            hasAlarmModule: () => true,
            usesNativeAlarm: () => native,
            getAlarmModule: () => ({
                keepRinging: record('keepRinging'),
                stopInAppRinging: record('stopInApp'),
                stopOccurrence: record('stop'),
                acknowledgeOccurrence: record('acknowledge'),
            }),
        },
        './occurrences': { getOccurrence: async () => ({ silencedAt }), markSilenced: record('silenced') },
    };
    const module = { exports: {} };
    vm.runInNewContext(code, {
        module, exports: module.exports, Promise,
        require: (name) => {
            if (!(name in dependencies)) throw new Error(`Unexpected dependency ${name}`);
            return dependencies[name];
        },
    });
    return { ringing: module.exports, calls };
}

test('solving a one-shot alarm disables it before the native alarm is stopped', async () => {
    const { ringing, calls } = loadRinging();
    await ringing.silenceAlarm({ alarmId: 'a', occurrenceId: 'one', alarm: { ...alarm, repeatDays: [] } });
    assert.deepEqual(calls, [['disable', 'a'], ['stop', 'a', 'one'], ['acknowledge', 'one']]);
});

test('without native scheduling an unsolved alarm keeps postponing its nags until it is silenced', async () => {
    const target = { alarmId: 'a', occurrenceId: 'one', alarm };
    const unsolved = loadRinging({ native: false });
    await unsolved.ringing.keepRinging(target);
    assert.deepEqual(unsolved.calls, [['keepRinging', 'a', 'sound'], ['postpone', 'a']]);

    const solved = loadRinging({ native: false, silencedAt: 1 });
    await solved.ringing.keepRinging(target);
    assert.deepEqual(solved.calls, []);
});

test('native alarm capability requires both a supported platform and the linked module', () => {
    const source = fs.readFileSync(path.join(__dirname, '../modules/alarm-module/src/index.ts'), 'utf8');
    const code = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;

    const loadModule = (nativeModule, os, version, environment = 'storeClient') => {
        const module = { exports: {} };
        vm.runInNewContext(code, {
            module,
            exports: module.exports,
            require(name) {
                if (name === 'expo-modules-core') {
                    return { requireOptionalNativeModule: () => nativeModule };
                }
                if (name === 'react-native') return { Platform: { OS: os, Version: version } };
                if (name === 'expo-constants') return {
                    __esModule: true, default: { executionEnvironment: environment },
                    ExecutionEnvironment: { StoreClient: 'storeClient' },
                };
                throw new Error(`Unexpected dependency ${name}`);
            },
        });
        return module.exports;
    };

    assert.equal(loadModule(null, 'android', 35).usesNativeAlarm(), false);
    assert.equal(loadModule({}, 'android', 35).usesNativeAlarm(), true);
    assert.equal(loadModule(null, 'ios', 26).usesNativeAlarm(), false);
    assert.equal(loadModule({}, 'ios', 25).usesNativeAlarm(), false);
    assert.equal(loadModule({}, 'ios', 26).usesNativeAlarm(), true);
    assert.equal(loadModule(null, 'ios', 26, 'standalone').usesNativeAlarm(), true);
    assert.throws(() => loadModule(null, 'android', 35, 'standalone').getAlarmModule(), /Development Build/);
});

test('removing disabled alarms is independent of permission to schedule new alarms', async () => {
    const { scheduler, calls } = setup({ exactAlarm: false });
    await scheduler.cancelMissingNativeAlarms([alarm, { ...alarm, id: 'b', isEnabled: false }]);
    await assert.rejects(scheduler.syncNotifications([alarm]), /알람 권한/);
    assert.deepEqual(calls, [['cancelMissing', ['a']]]);
});

test('repeating cancellation reconciliation is idempotent', async () => {
    const { scheduler, calls, scheduled } = setup();
    await scheduler.cancelMissingNativeAlarms([alarm]);
    await scheduler.cancelMissingNativeAlarms([alarm]);
    assert.deepEqual(calls, [['cancelMissing', ['a']], ['cancelMissing', ['a']]]);
    assert.deepEqual([...scheduled], ['a']);
});

test('permission denial still reconciles deleted Android alarms in the sync hook', async () => {
    const source = fs.readFileSync(path.join(__dirname, '../src/features/alarm/hooks/useAlarmNotificationSync.ts'), 'utf8');
    const code = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    for (const denied of ['exact', 'notifications']) {
        const calls = [];
        const native = {
            addListener: () => ({ remove() {} }),
            getPermissions: async () => ({ supported: true, exactAlarm: denied !== 'exact', fullScreen: true }),
        };
        const storeState = {
            alarmsByUser: { user: [alarm] },
            pendingQuestionSyncByUser: { user: {} },
            enqueueDuePreparations: () => {},
        };
        const useAlarmStore = (selector) => selector(storeState);
        useAlarmStore.getState = () => storeState;
        const dependencies = {
            react: {
                useEffect: (fn) => { fn(); },
                useRef: (value) => ({ current: value }),
                useState: (value) => [value, () => {}],
            },
            'react-native': {
                Alert: { alert: () => {} },
                AppState: { addEventListener: () => ({ remove() {} }) },
                Linking: {},
                Platform: { OS: 'android' },
            },
            '../../../../modules/alarm-module/src': { usesNativeAlarm: () => true, getAlarmModule: () => native },
            '@/lib/i18n': { t: (key) => key },
            '@/features/user/hooks/useUser': { useUser: () => ({ data: { id: 'user' }, isPending: false }) },
            '@/lib/api/request': { ApiError: class ApiError extends Error {} },
            '@/features/user/api/session/session': {
                readSession: async () => null,
                withSessionLock: async (operation) => operation(),
            },
            '@/features/settings/hooks/useSettingStore': { useSettingStore: (selector) => selector({ notificationsEnabled: false }) },
            './useAlarmStore': {
                useAlarmStore,
                selectPendingQuestionSync: (state, userId) =>
                    state.pendingQuestionSyncByUser[userId] ?? {},
            },
            './useAlarmStoreHydrated': { useAlarmStoreHydrated: () => true },
            '../utils/preparation': { settingsKeyOf: () => 'key' },
            '@/features/question/api/recommendations': {
                cancelQuestionPreparation: async () => {},
                queueQuestionPreparation: async () => {},
            },
            '../notifications/preparationReady': { markPreparing() {} },
            '../utils/rememberPreparation': { rememberPreparation: async () => {} },
            '@/features/question/preparedQuestions': { removePreparedQuestion: async () => {} },
            '../notifications/scheduler': {
                setupNotifications: async () => {},
                cancelMissingNativeAlarms: async (alarms) => calls.push(['cancel', alarms.map((item) => item.id)]),
                ensureNotificationPermission: async () => denied !== 'notifications',
                syncNotifications: async () => calls.push(['sync']),
            },
        };
        const module = { exports: {} };
        vm.runInNewContext(code, {
            module, exports: module.exports, console,
            setInterval: () => 0, clearInterval() {},
            require: (name) => {
                if (!(name in dependencies)) throw new Error(`Unexpected dependency ${name}`);
                return dependencies[name];
            },
        });
        module.exports.useAlarmNotificationSync();
        await new Promise((resolve) => setImmediate(resolve));
        assert.deepEqual(calls, [['cancel', ['a']]]);
    }
});

test('preparation sync reuses requests, replaces conflicts and retains terminal failures for retry', async () => {
    const source = fs.readFileSync(path.join(__dirname, '../src/features/alarm/hooks/useAlarmNotificationSync.ts'), 'utf8');
    const code = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    for (const scenario of ['reuse', 'conflict', 'failed', 'hold']) {
        const calls = [];
        class ApiError extends Error {
            constructor(code) { super(code); this.code = code; }
        }
        const pending = { requestId: 'request', action: 'prepare', alarm, holdExisting: scenario === 'hold' };
        const state = {
            alarmsByUser: { user: [alarm] },
            pendingQuestionSyncByUser: { user: { a: pending } },
            clearQuestionSync: () => calls.push('clear'),
            retryQuestionSync: () => calls.push('retry'),
            failQuestionSync: () => calls.push('fail'),
            enqueueDuePreparations: () => {},
        };
        const useAlarmStore = (selector) => selector(state);
        useAlarmStore.getState = () => state;
        let attempts = 0;
        const dependencies = {
            react: { useEffect: (fn) => { fn(); }, useRef: (value) => ({ current: value }), useState: (value) => [value, () => {}] },
            'react-native': {
                Alert: { alert() {} }, AppState: { addEventListener: () => ({ remove() {} }) },
                Linking: {}, Platform: { OS: 'ios' },
            },
            '../../../../modules/alarm-module/src': { usesNativeAlarm: () => false },
            '@/lib/i18n': { t: (key) => key },
            '@/features/user/hooks/useUser': { useUser: () => ({ data: { id: 'user' }, isPending: false }) },
            '@/features/settings/hooks/useSettingStore': { useSettingStore: (selector) => selector({ notificationsEnabled: false }) },
            './useAlarmStore': { useAlarmStore, selectPendingQuestionSync: (item, userId) => item.pendingQuestionSyncByUser[userId] },
            './useAlarmStoreHydrated': { useAlarmStoreHydrated: () => true },
            '../utils/preparation': { settingsKeyOf: () => 'key' },
            '@/lib/api/request': { ApiError },
            '@/features/user/api/session/session': { readSession: async () => null, withSessionLock: async (fn) => fn() },
            '@/features/question/api/recommendations': {
                queueQuestionPreparation: async () => {
                    calls.push('prepare');
                    if (scenario === 'conflict' && attempts++ === 0) throw new ApiError('PREPARATION_EXISTS');
                    return { status: scenario === 'failed' ? 'failed' : 'pending' };
                },
                cancelQuestionPreparation: async () => { calls.push('cancel'); return {}; },
            },
            '../notifications/preparationReady': { markPreparing() {} },
            '../utils/rememberPreparation': { rememberPreparation: async () => {} },
            '@/features/question/preparedQuestions': { removePreparedQuestion: async () => { calls.push('removeStored'); } },
            '../notifications/scheduler': {
                setupNotifications: async () => {}, ensureNotificationPermission: async () => false,
            },
        };
        const module = { exports: {} };
        vm.runInNewContext(code, {
            module, exports: module.exports, console: { error() {} },
            setInterval: () => 0, clearInterval() {},
            require: (name) => {
                if (!(name in dependencies)) throw new Error(`Unexpected dependency ${name}`);
                return dependencies[name];
            },
        });
        module.exports.useAlarmNotificationSync();
        await new Promise((resolve) => setImmediate(resolve));
        assert.deepEqual(calls, scenario === 'conflict'
            ? ['prepare', 'cancel', 'removeStored', 'prepare', 'clear']
            : scenario === 'hold' ? ['cancel', 'removeStored', 'prepare', 'clear']
            : scenario === 'failed' ? ['prepare', 'retry'] : ['prepare', 'clear']);
    }
});

test('a failed user lookup preserves reservations while a saved session exists', async () => {
    const source = fs.readFileSync(path.join(__dirname, '../src/features/alarm/hooks/useAlarmNotificationSync.ts'), 'utf8');
    const code = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    for (const hasSession of [true, false]) {
        const calls = [];
        const state = { alarmsByUser: {}, pendingQuestionSyncByUser: {} };
        const useAlarmStore = (selector) => selector(state);
        useAlarmStore.getState = () => state;
        const dependencies = {
            react: { useEffect: (fn) => { fn(); }, useRef: (value) => ({ current: value }), useState: (value) => [value, () => {}] },
            'react-native': { Alert: { alert() {} }, AppState: { addEventListener: () => ({ remove() {} }) }, Linking: {}, Platform: { OS: 'ios' } },
            '../../../../modules/alarm-module/src': { usesNativeAlarm: () => false },
            '@/lib/i18n': { t: (key) => key },
            '@/features/user/hooks/useUser': { useUser: () => ({ data: undefined, isPending: false }) },
            '@/features/settings/hooks/useSettingStore': { useSettingStore: (selector) => selector({ notificationsEnabled: false }) },
            './useAlarmStore': { useAlarmStore, selectPendingQuestionSync: () => ({}) },
            './useAlarmStoreHydrated': { useAlarmStoreHydrated: () => true },
            '../utils/preparation': { settingsKeyOf: () => 'key' },
            '@/lib/api/request': { ApiError: class ApiError extends Error {} },
            '@/features/user/api/session/session': {
                readSession: async () => hasSession ? { userId: 'user' } : null,
                withSessionLock: async (operation) => operation(),
            },
            '@/features/question/api/recommendations': {},
            '../notifications/preparationReady': { markPreparing() {} },
            '../utils/rememberPreparation': { rememberPreparation: async () => {} },
            '@/features/question/preparedQuestions': { removePreparedQuestion: async () => {} },
            '../notifications/scheduler': {
                setupNotifications: async () => {},
                cancelAllAlarmNotifications: async () => calls.push('cancel'),
            },
        };
        const module = { exports: {} };
        vm.runInNewContext(code, {
            module, exports: module.exports, console,
            require: (name) => {
                if (!(name in dependencies)) throw new Error(`Unexpected dependency ${name}`);
                return dependencies[name];
            },
        });
        module.exports.useAlarmNotificationSync();
        await new Promise((resolve) => setImmediate(resolve));
        assert.deepEqual(calls, hasSession ? [] : ['cancel']);
    }
});

test('a deleted alarm does not hide another pending alarm', () => {
    const source = fs.readFileSync(path.join(__dirname, '../src/features/alarm/hooks/useAlarmNotificationNavigation.ts'), 'utf8');
    const code = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const module = { exports: {} };
    vm.runInNewContext(code, {
        module, exports: module.exports, Set,
        require: () => ({}),
    });
    const pending = [
        { id: 'deleted', pendingStop: true },
        { id: 'first', pendingStop: true },
        { id: 'second', pendingStop: true },
    ];
    assert.equal(module.exports.selectAlarmToRecover(pending, new Set(['first', 'second'])).id, 'first');
    assert.equal(module.exports.selectAlarmToRecover(pending, new Set(['second'])).id, 'second');
    assert.equal(module.exports.selectAlarmToRecover(pending, new Set()), undefined);
});

test('iOS notification and its nag map to one occurrence, while the next week is distinct', () => {
    const source = fs.readFileSync(path.join(__dirname, '../src/features/alarm/hooks/useAlarmNotificationNavigation.ts'), 'utf8');
    const code = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const module = { exports: {} };
    vm.runInNewContext(code, { module, exports: module.exports, require: () => ({}), Date });
    const day = new Date(2026, 11, 6, 7, 30).getTime() / 1000;
    const notification = (identifier, date) => ({ date, request: { identifier } });
    const first = module.exports.fallbackOccurrence(notification('a:0', day), alarm);
    const nag = module.exports.fallbackOccurrence(notification('a:nag-2', day + 120), alarm);
    const next = module.exports.fallbackOccurrence(notification('a:0', day + 7 * 86400), alarm);
    assert.equal(first.occurrenceId, nag.occurrenceId);
    assert.notEqual(first.occurrenceId, next.occurrenceId);
});

test('an unsolved alarm reopens its question without being turned off', async () => {
    const source = fs.readFileSync(path.join(__dirname, '../src/features/alarm/hooks/useAlarmNotificationNavigation.ts'), 'utf8');
    const code = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const calls = [];
    const native = {
        getRingingAlarms: async () => [
            { id: 'deleted', occurrenceId: 'old', state: 'stopped' },
            { id: 'a', occurrenceId: 'one', state: 'stopped' },
        ],
        addListener: () => ({ remove() {} }),
    };
    const dependencies = {
        react: { useEffect: (fn) => fn(), useRef: (value) => ({ current: value }), useState: (value) => [value, () => {}] },
        'react-native': { AppState: { addEventListener: () => ({ remove() {} }) } },
        'expo-crypto': { randomUUID: () => 'random' },
        'expo-notifications': { useLastNotificationResponse: () => null },
        'expo-router': {
            useRootNavigationState: () => ({ key: 'ready' }),
            usePathname: () => '/',
            useGlobalSearchParams: () => ({}),
            router: { push: (route) => calls.push(['push', route.params.occurrenceId]) },
        },
        '../../../../modules/alarm-module/src': { usesNativeAlarm: () => true, getAlarmModule: () => native },
        './useAlarms': { useAlarms: () => ({ alarms: [alarm], isReady: true }) },
        './useAlarmStoreHydrated': { useAlarmStoreHydrated: () => true },
        '@/features/execution/occurrences': {
            listOccurrences: async () => [{ occurrenceId: 'one', alarmId: 'a', state: 'solving' }],
            isFinished: () => false,
            isSolving: () => true,
        },
        '@/features/execution/ringing': { silenceAlarm: async ({ occurrenceId }) => calls.push(['silence', occurrenceId]) },
        '@/features/execution/hooks/useExecutionStore': { useExecutionStore: (selector) => selector({ setOutcome() {} }) },
        '@/features/user/hooks/useUser': { useUser: () => ({ data: { id: 'user' } }) },
    };
    const module = { exports: {} };
    vm.runInNewContext(code, {
        module, exports: module.exports, console,
        require: (name) => {
            if (!(name in dependencies)) throw new Error(`Unexpected dependency ${name}`);
            return dependencies[name];
        },
    });
    module.exports.useAlarmNotificationNavigation();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(calls, [['push', 'one']]);
});

test('a saved result is completed and restored before opening the result screen', async () => {
    const source = fs.readFileSync(path.join(__dirname, '../src/features/alarm/hooks/useAlarmNotificationNavigation.ts'), 'utf8');
    const code = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const calls = [];
    const record = { occurrenceId: 'one', alarmId: 'deleted', state: 'result_saved', result: {} };
    const native = {
        getRingingAlarms: async () => [],
        addListener: () => ({ remove() {} }),
    };
    const dependencies = {
        react: { useEffect: (fn) => fn(), useRef: (value) => ({ current: value }), useState: (value) => [value, () => {}] },
        'react-native': { AppState: { addEventListener: () => ({ remove() {} }) } },
        'expo-crypto': { randomUUID: () => 'random' },
        'expo-notifications': { useLastNotificationResponse: () => null },
        'expo-router': {
            useRootNavigationState: () => ({ key: 'ready' }), usePathname: () => '/',
            useGlobalSearchParams: () => ({}),
            router: { push: (route) => calls.push(['push', route.pathname, route.params.occurrenceId]) },
        },
        '../../../../modules/alarm-module/src': { usesNativeAlarm: () => true, getAlarmModule: () => native },
        './useAlarms': { useAlarms: () => ({ alarms: [], isReady: true }) },
        './useAlarmStoreHydrated': { useAlarmStoreHydrated: () => true },
        '@/features/execution/occurrences': {
            listOccurrences: async () => [record],
            completeOccurrence: async (id) => calls.push(['complete', id]),
            restoreOutcome: () => ({ alarmId: 'deleted' }),
        },
        '@/features/execution/ringing': { silenceAlarm: async ({ occurrenceId }) => calls.push(['silence', occurrenceId]) },
        '@/features/execution/hooks/useExecutionStore': {
            useExecutionStore: (selector) => selector({ setOutcome: (result) => calls.push(['outcome', result.alarmId]) }),
        },
        '@/features/user/hooks/useUser': { useUser: () => ({ data: { id: 'user' } }) },
    };
    const module = { exports: {} };
    vm.runInNewContext(code, {
        module, exports: module.exports, console,
        require: (name) => {
            if (!(name in dependencies)) throw new Error(`Unexpected dependency ${name}`);
            return dependencies[name];
        },
    });
    module.exports.useAlarmNotificationNavigation();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(calls, [
        ['complete', 'one'], ['outcome', 'deleted'], ['push', '/execution/completed', 'one'],
    ]);
});

test('older iOS keeps notification scheduling and does not call native module', async () => {
    const { scheduler, calls } = setup({ native: false });
    await scheduler.syncNotifications([alarm]);
    assert.equal(calls.filter(([kind]) => kind === 'schedule').length, 11);
    assert.equal(calls.some(([kind]) => kind === 'sync'), false);
    await scheduler.resetNags(alarm.id, alarm);
    assert.equal(calls.some(([kind]) => kind === 'dismiss'), true);
});
