const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');
const { QueryClient, QueryObserver, dehydrate, onlineManager } = require('@tanstack/react-query');
const React = require('react');
const { renderToString } = require('react-dom/server');
const { QueryClientProvider } = require('@tanstack/react-query');

const apiDir = path.resolve(__dirname, '../src/features/user/api');
const queryClientPath = path.resolve(__dirname, '../src/lib/storage/queryClient');
const queriesPath = path.resolve(__dirname, '../src/features/user/queries/user.queries');
const providerPath = path.resolve(__dirname, '../src/providers/QueryProvider');
const hooksDir = path.resolve(__dirname, '../src/features/user/hooks');
const srcDir = path.resolve(__dirname, '../src');
const user = {
    id: 'user-id',
    name: 'test',
    createdAt: '2026-01-01T00:00:00.000Z',
};

function createApi({
    platform = 'ios',
    dev = true,
    browser = true,
    url = 'https://api.example.test',
    storage = new Map(),
} = {}) {
    const modules = new Map();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const asyncStorage = new Map();
    let fetchImpl = () => {
        throw new Error('Unexpected request');
    };
    const secureStore = {
        getItemAsync: async (key) => storage.get(key) ?? null,
        setItemAsync: async (key, value) => {
            storage.set(key, value);
        },
        deleteItemAsync: async (key) => {
            storage.delete(key);
        },
    };

    function load(name) {
        const file = path.resolve(apiDir, name);
        if (file === queryClientPath) return { queryClient };
        if (modules.has(file)) return modules.get(file).exports;
        const extension = fs.existsSync(`${file}.ts`) ? '.ts' : '.tsx';
        const source = fs.readFileSync(`${file}${extension}`, 'utf8');
        const js = ts.transpileModule(source, {
            compilerOptions: {
                module: ts.ModuleKind.CommonJS,
                target: ts.ScriptTarget.ES2022,
                jsx: ts.JsxEmit.ReactJSX,
            },
        }).outputText;
        const module = { exports: {} };
        modules.set(file, module);
        const requireModule = (id) => {
            if (id === 'expo-secure-store') return secureStore;
            if (id === 'react-native') return { Platform: { OS: platform } };
            if (id === 'zod') return require('zod');
            if (id === '@tanstack/react-query') return require('@tanstack/react-query');
            if (id === '@tanstack/query-async-storage-persister' ||
                id === '@tanstack/react-query-persist-client' ||
                id === 'react/jsx-runtime') return require(id);
            if (id === '@react-native-async-storage/async-storage') {
                return {
                    __esModule: true,
                    default: {
                        getItem: async (key) => asyncStorage.get(key) ?? null,
                        setItem: async (key, value) => { asyncStorage.set(key, value); },
                        removeItem: async (key) => { asyncStorage.delete(key); },
                    },
                };
            }
            if (id.startsWith('@/')) return load(path.resolve(srcDir, id.slice(2)));
            if (id.startsWith('.')) return load(path.resolve(path.dirname(file), id));
            throw new Error(`Unexpected import: ${id}`);
        };
        const context = {
            module,
            exports: module.exports,
            require: requireModule,
            process: { env: { EXPO_PUBLIC_API_URL: url } },
            __DEV__: dev,
            fetch: (...args) => fetchImpl(...args),
            URL,
            Date,
            Promise,
            JSON,
            Number,
            Error,
            encodeURIComponent,
            ...(browser ? { window: {} } : {}),
        };
        vm.runInNewContext(js, context, { filename: `${name}.js` });
        return module.exports;
    }

    return {
        login: load('login').login,
        signup: load('signup').signup,
        logout: load('logout').logout,
        getUser: load('user').getUser,
        userQueryOptions: load(queriesPath).userQueryOptions,
        queryClient,
        loadProvider: () => load(providerPath).default,
        loadHook: (name) => load(path.join(hooksDir, name))[name],
        asyncStorage,
        secureStore,
        storage,
        setFetch: (fn) => {
            fetchImpl = fn;
        },
    };
}

function jsonResponse(body, status = 200) {
    return new Response(JSON.stringify(body), { status });
}

function loginResponse(
    token = 'secret-token',
    expiresAt = '2099-01-01T00:00:00.000Z',
) {
    return jsonResponse({ token, expiresAt, user });
}

test('signup and login use server contracts and authenticated user lookup', async () => {
    const api = createApi();
    const calls = [];
    api.setFetch(async (url, options) => {
        calls.push({ url, options });
        if (url.endsWith('/auth/signup')) return jsonResponse(user, 201);
        if (url.endsWith('/auth/login')) return loginResponse();
        return jsonResponse(user);
    });

    assert.equal(
        (await api.signup('test', 'password1')).createdAt.toISOString(),
        user.createdAt,
    );
    assert.deepEqual(JSON.parse(calls[0].options.body), {
        name: 'test',
        password: 'password1',
    });
    assert.equal(api.storage.size, 0);
    assert.equal((await api.login('test', 'password1')).id, user.id);
    assert.equal((await api.getUser()).name, 'test');
    assert.equal(calls[2].url, 'https://api.example.test/users/user-id');
    assert.equal(calls[2].options.headers.Authorization, 'Bearer secret-token');
    assert.equal(
        JSON.parse(api.storage.get('user_session')).token,
        'secret-token',
    );
});

test('server error code is available for distinguishing insufficient balance', async () => {
    const api = createApi();
    api.setFetch(async () => new Response(JSON.stringify({
        error: { code: 'INSUFFICIENT_BALANCE', message: 'Insufficient balance.' },
    }), { status: 409, headers: { 'content-type': 'application/json' } }));
    await assert.rejects(api.login('test', 'password1'),
        (error) => error.status === 409 && error.code === 'INSUFFICIENT_BALANCE');
});

test('logout clears local storage even when the server logout request fails', async () => {
    const api = createApi();
    api.setFetch(async () => loginResponse());
    await api.login('test', 'password1');
    api.setFetch(async () => {
        throw new Error('offline');
    });
    await assert.rejects(api.logout(), /offline/);
    assert.equal(api.storage.size, 0);

    api.setFetch(async () => loginResponse());
    await api.login('test', 'password1');
    api.setFetch(async () => jsonResponse({ error: 'server error' }, 500));
    await assert.rejects(api.logout(), (error) => error.status === 500);
    assert.equal(api.storage.size, 0);

    api.setFetch(async () => loginResponse());
    await api.login('test', 'password1');
    api.setFetch(async (url, options) => {
        assert.equal(url, 'https://api.example.test/auth/logout');
        assert.equal(options.headers.Authorization, 'Bearer secret-token');
        return new Response(null, { status: 204 });
    });
    await api.logout();
    assert.equal(api.storage.size, 0);
    await assert.rejects(api.getUser(), /세션이 없습니다/);

    api.setFetch(async () => loginResponse());
    await api.login('test', 'password1');
    api.setFetch(async () => jsonResponse({ error: 'invalid' }, 401));
    await assert.rejects(api.logout(), (error) => error.status === 401);
    assert.equal(api.storage.size, 0);
});

test('expired sessions and 401 responses clear the session', async () => {
    const api = createApi();
    api.storage.set(
        'user_session',
        JSON.stringify({
            token: 'expired',
            userId: user.id,
            expiresAt: '2000-01-01T00:00:00.000Z',
        }),
    );
    await assert.rejects(api.getUser(), /만료/);
    assert.equal(api.storage.size, 0);
    api.setFetch(async () => loginResponse());
    await api.login('test', 'password1');
    api.setFetch(async () => jsonResponse({ error: 'invalid' }, 401));
    await assert.rejects(api.getUser(), (error) => error.status === 401);
    assert.equal(api.storage.size, 0);
});

test('a late 401 cannot remove a newer login session', async () => {
    const api = createApi();
    let finishLookup;
    api.setFetch(async () => loginResponse('old'));
    await api.login('test', 'password1');
    api.setFetch(
        () =>
            new Promise((resolve) => {
                finishLookup = resolve;
            }),
    );
    const lookup = api.getUser();
    while (!finishLookup) await new Promise((resolve) => setImmediate(resolve));
    api.setFetch(async () => loginResponse('new'));
    await api.login('test', 'password1');
    finishLookup(jsonResponse({ error: 'invalid' }, 401));
    await assert.rejects(lookup, (error) => error.status === 401);
    assert.equal(JSON.parse(api.storage.get('user_session')).token, 'new');
});

test('web session is memory-only and production refuses HTTP', async () => {
    const api = createApi({ platform: 'web' });
    api.setFetch(async () => loginResponse());
    await api.login('test', 'password1');
    assert.equal(api.storage.size, 0);
    api.setFetch(async () => jsonResponse(user));
    assert.equal((await api.getUser()).id, user.id);

    const production = createApi({ dev: false, url: 'http://localhost:3000' });
    await assert.rejects(production.login('test', 'password1'), /HTTPS/);

    const server = createApi({ platform: 'web', browser: false });
    await assert.rejects(server.getUser(), /브라우저/);
});

test('web user query keeps session and profile out of native storage', async () => {
    const api = createApi({ platform: 'web' });
    api.setFetch(async () => loginResponse());
    await api.login('test', 'password1');
    api.setFetch(async () => jsonResponse(user));
    assert.equal((await api.queryClient.fetchQuery(api.userQueryOptions())).id, user.id);
    assert.equal(api.storage.size, 0);
    api.setFetch(async () => new Response(null, { status: 204 }));
    await api.logout();
    assert.equal(api.queryClient.getQueryData(['user', 'current']), undefined);
    assert.equal(api.storage.size, 0);
});

test('invalid login response and failed login do not replace the current session', async () => {
    const api = createApi();
    api.setFetch(async () => loginResponse());
    await api.login('test', 'password1');
    api.setFetch(async () =>
        jsonResponse({ token: 'new', expiresAt: 'bad', user }),
    );
    await assert.rejects(
        api.login('test', 'password1'),
        /유효하지 않은 로그인/,
    );
    api.setFetch(async () => jsonResponse({ error: 'invalid' }, 401));
    await assert.rejects(
        api.login('test', 'wrong'),
        (error) => error.status === 401,
    );
    assert.equal(
        JSON.parse(api.storage.get('user_session')).token,
        'secret-token',
    );
});

test('rejects invalid user responses and preserves valid optional email', async () => {
    const api = createApi();
    api.setFetch(async () => jsonResponse({ ...user, email: null }));
    await assert.rejects(api.signup('test', 'password1'), /유효하지 않은 사용자 응답/);

    api.setFetch(async () => jsonResponse({ ...user, createdAt: 'invalid' }));
    await assert.rejects(api.signup('test', 'password1'), /생성 시각/);

    api.setFetch(async () => jsonResponse({ ...user, email: 'test@example.com', extra: true }));
    const result = await api.signup('test', 'password1', 'test@example.com');
    assert.equal(result.email, 'test@example.com');
    assert.equal('extra' in result, false);
});

test('rejects malformed stored sessions without sending a request', async () => {
    const api = createApi();
    for (const session of [
        { token: '', userId: user.id, expiresAt: '2099-01-01T00:00:00.000Z' },
        { token: 'token', userId: '', expiresAt: '2099-01-01T00:00:00.000Z' },
        { token: 'token', userId: user.id, expiresAt: 'invalid' },
    ]) {
        api.storage.set('user_session', JSON.stringify(session));
        await assert.rejects(api.getUser(), /저장된 세션이 유효하지 않습니다/);
    }
});

test('rejects missing user and expired login responses without saving a session', async () => {
    const api = createApi();
    api.setFetch(async () => jsonResponse({
        token: 'token',
        expiresAt: '2099-01-01T00:00:00.000Z',
    }));
    await assert.rejects(api.login('test', 'password1'), /유효하지 않은 로그인/);

    api.setFetch(async () => loginResponse('token', '2000-01-01T00:00:00.000Z'));
    await assert.rejects(api.login('test', 'password1'), /유효하지 않은 로그인/);
    assert.equal(api.storage.size, 0);
});

test('user query saves securely, restores dates and clears on logout', async () => {
    const api = createApi();
    api.setFetch(async () => loginResponse());
    await api.login('test', 'password1');
    api.setFetch(async () => jsonResponse(user));
    const loaded = await api.queryClient.fetchQuery(api.userQueryOptions());
    assert.equal(loaded.createdAt.toISOString(), user.createdAt);
    assert.equal(JSON.parse(api.storage.get('user_profile')).id, user.id);

    const restarted = createApi({ storage: api.storage });
    restarted.setFetch(async () => { throw new Error('offline'); });
    onlineManager.setOnline(false);
    try {
        await assert.rejects(restarted.queryClient.fetchQuery(restarted.userQueryOptions()), /offline/);
    } finally {
        onlineManager.setOnline(true);
    }
    const restored = restarted.queryClient.getQueryData(['user', 'current']);
    assert.equal(restored.createdAt.toISOString(), user.createdAt);

    restarted.setFetch(async () => new Response(null, { status: 204 }));
    await restarted.logout();
    assert.equal(restarted.storage.has('user_profile'), false);
    assert.equal(restarted.queryClient.getQueryData(['user', 'current']), undefined);
});

test('unauthorized user query deletes the cache and exposes the 401 error', async () => {
    const api = createApi();
    api.setFetch(async () => loginResponse());
    await api.login('test', 'password1');
    api.setFetch(async () => jsonResponse(user));
    await api.queryClient.fetchQuery(api.userQueryOptions());
    api.setFetch(async () => jsonResponse({ error: 'invalid' }, 401));
    await assert.rejects(api.queryClient.fetchQuery(api.userQueryOptions()), (error) => error.status === 401);
    assert.equal(api.storage.size, 0);
    assert.equal(api.queryClient.getQueryData(['user', 'current']), undefined);
    assert.equal(api.queryClient.getQueryState(['user', 'current']).status, 'error');
});

test('expired user query deletes the profile and reports the expiry', async () => {
    const api = createApi();
    api.storage.set('user_session', JSON.stringify({
        token: 'expired', userId: user.id, expiresAt: '2000-01-01T00:00:00.000Z',
    }));
    api.storage.set('user_profile', JSON.stringify(user));
    api.queryClient.setQueryData(['user', 'current'], user);
    await assert.rejects(api.queryClient.fetchQuery(api.userQueryOptions()), /만료/);
    assert.equal(api.storage.size, 0);
    assert.equal(api.queryClient.getQueryData(['user', 'current']), undefined);
});

test('secure storage errors are exposed instead of falling back to plain storage', async () => {
    const api = createApi();
    api.setFetch(async () => loginResponse());
    await api.login('test', 'password1');
    api.setFetch(async () => jsonResponse(user));
    api.secureStore.setItemAsync = async () => { throw new Error('secure storage failed'); };
    await assert.rejects(api.queryClient.fetchQuery(api.userQueryOptions()), /secure storage failed/);
    assert.equal(api.storage.has('user_profile'), false);
    assert.equal(api.asyncStorage.size, 0);
});

test('a late user response cannot restore data after logout', async () => {
    const api = createApi();
    api.setFetch(async () => loginResponse());
    await api.login('test', 'password1');
    let finishRequest;
    let requestStarted;
    const started = new Promise((resolve) => { requestStarted = resolve; });
    api.setFetch(() => new Promise((resolve) => {
        finishRequest = resolve;
        requestStarted();
    }));
    const pending = api.queryClient.fetchQuery(api.userQueryOptions());
    const completion = pending.catch(() => undefined);
    await started;
    api.setFetch(async () => new Response(null, { status: 204 }));
    await api.logout();
    finishRequest(jsonResponse(user));
    await completion;
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(api.storage.has('user_profile'), false);
    assert.equal(api.queryClient.getQueryData(['user', 'current']), undefined);
});

test('session expiry during a user request clears the saved profile', async () => {
    const api = createApi();
    api.setFetch(async () => loginResponse());
    await api.login('test', 'password1');
    let finishRequest;
    let requestStarted;
    const started = new Promise((resolve) => { requestStarted = resolve; });
    api.setFetch(() => new Promise((resolve) => {
        finishRequest = resolve;
        requestStarted();
    }));
    const pending = api.queryClient.fetchQuery(api.userQueryOptions());
    const failure = assert.rejects(pending, /만료/);
    await started;
    api.storage.set('user_session', JSON.stringify({
        token: 'secret-token', userId: user.id, expiresAt: '2000-01-01T00:00:00.000Z',
    }));
    finishRequest(jsonResponse(user));
    await failure;
    assert.equal(api.storage.size, 0);
    assert.equal(api.queryClient.getQueryData(['user', 'current']), undefined);
});

test('switching accounts discards the previous profile and query', async () => {
    const api = createApi();
    api.setFetch(async () => loginResponse());
    await api.login('test', 'password1');
    api.setFetch(async () => jsonResponse(user));
    await api.queryClient.fetchQuery(api.userQueryOptions());

    const other = { ...user, id: 'other-user', name: 'other' };
    api.setFetch(async () => jsonResponse({
        token: 'other-token', expiresAt: '2099-01-01T00:00:00.000Z', user: other,
    }));
    await api.login('other', 'password1');
    assert.equal(api.storage.has('user_profile'), false);
    assert.equal(api.queryClient.getQueryData(['user', 'current']), undefined);
    api.setFetch(async () => jsonResponse(other));
    assert.equal((await api.queryClient.fetchQuery(api.userQueryOptions())).id, other.id);
});

test('refuses to restore a profile belonging to another session', async () => {
    const api = createApi();
    api.setFetch(async () => loginResponse());
    await api.login('test', 'password1');
    api.storage.set('user_profile', JSON.stringify({ ...user, id: 'other-user' }));
    await assert.rejects(api.queryClient.fetchQuery(api.userQueryOptions()), /세션과 일치하지 않습니다/);
    assert.equal(api.queryClient.getQueryData(['user', 'current']), undefined);
});

test('active user query updates on login and clears on logout', async () => {
    const api = createApi();
    const observer = new QueryObserver(api.queryClient, api.userQueryOptions());
    let resolveUser;
    const received = new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('User query did not update')), 3000);
        resolveUser = (result) => {
            if (result.data?.id === user.id) {
                clearTimeout(timeout);
                resolve();
            }
        };
    });
    const unsubscribe = observer.subscribe((result) => resolveUser(result));
    api.setFetch(async (url) =>
        url.endsWith('/auth/login') ? loginResponse() : jsonResponse(user),
    );
    try {
        await api.login('test', 'password1');
        await received;
        api.setFetch(async () => new Response(null, { status: 204 }));
        await api.logout();
        assert.equal(observer.getCurrentResult().data, undefined);
    } finally {
        unsubscribe();
    }
});

test('provider excludes user queries from persisted and restored AsyncStorage cache', async () => {
    const api = createApi();
    const Provider = api.loadProvider();
    const options = Provider({ children: null }).props.persistOptions;
    api.queryClient.setQueryData(['user', 'current'], user);
    api.queryClient.setQueryData(['other'], 'data');
    const userMutation = api.queryClient.getMutationCache().build(api.queryClient, {
        mutationKey: ['user', 'auth', 'login'],
    });
    userMutation.state = {
        ...userMutation.state,
        status: 'pending',
        isPaused: true,
        variables: { name: 'test', password: 'not-for-storage' },
    };
    const otherMutation = api.queryClient.getMutationCache().build(api.queryClient, {
        mutationKey: ['other', 'mutation'],
    });
    otherMutation.state = { ...otherMutation.state, status: 'pending', isPaused: true };
    const filtered = dehydrate(api.queryClient, options.dehydrateOptions);
    assert.deepEqual(filtered.queries.map((query) => query.queryKey[0]), ['other']);
    assert.deepEqual(filtered.mutations.map((mutation) => mutation.mutationKey[0]), ['other']);

    api.asyncStorage.set('LEARNING_ALARM_QUERY_CACHE', JSON.stringify({
        timestamp: Date.now(),
        buster: '',
        clientState: dehydrate(api.queryClient),
    }));
    const restored = await options.persister.restoreClient();
    assert.deepEqual(restored.clientState.queries.map((query) => query.queryKey[0]), ['other']);
    assert.deepEqual(restored.clientState.mutations.map((mutation) => mutation.mutationKey[0]), ['other']);
    const stored = JSON.parse(api.asyncStorage.get('LEARNING_ALARM_QUERY_CACHE'));
    assert.deepEqual(stored.clientState.queries.map((query) => query.queryKey[0]), ['other']);
    assert.equal(JSON.stringify(stored).includes('not-for-storage'), false);
});

test('separate user hooks expose the query and authentication mutations', async () => {
    const api = createApi();
    const useUser = api.loadHook('useUser');
    const useLogin = api.loadHook('useLogin');
    const useSignup = api.loadHook('useSignup');
    const useLogout = api.loadHook('useLogout');
    let result;
    function TestComponent() {
        result = { user: useUser(), login: useLogin(), signup: useSignup(), logout: useLogout() };
        return null;
    }
    renderToString(React.createElement(
        QueryClientProvider,
        { client: api.queryClient },
        React.createElement(TestComponent),
    ));

    assert.equal(result.user.user, undefined);
    assert.ok(result.user.userQuery);
    api.setFetch(async (url, options) => {
        if (url.endsWith('/auth/signup')) {
            assert.deepEqual(JSON.parse(options.body), {
                name: 'test', password: 'password1', email: 'test@example.com',
            });
            return jsonResponse(user, 201);
        }
        if (url.endsWith('/auth/login')) return loginResponse();
        if (url.endsWith('/auth/logout')) return new Response(null, { status: 204 });
        throw new Error('Unexpected request');
    });
    assert.equal((await result.signup.mutateAsync({
        name: 'test', password: 'password1', email: 'test@example.com',
    })).id, user.id);
    assert.equal(api.storage.size, 0);
    assert.equal((await result.login.mutateAsync({ name: 'test', password: 'password1' })).id, user.id);
    assert.equal(api.storage.has('user_session'), true);
    await result.logout.mutateAsync();
    assert.equal(api.storage.has('user_session'), false);

    api.setFetch(async () => jsonResponse({ error: 'invalid' }, 401));
    await assert.rejects(result.login.mutateAsync({ name: 'test', password: 'wrong' }),
        (error) => error.status === 401);
});

test('authentication hooks do not create the user query', () => {
    const api = createApi();
    const useLogin = api.loadHook('useLogin');
    const useSignup = api.loadHook('useSignup');
    const useLogout = api.loadHook('useLogout');
    function TestComponent() {
        useLogin();
        useSignup();
        useLogout();
        return null;
    }
    renderToString(React.createElement(
        QueryClientProvider,
        { client: api.queryClient },
        React.createElement(TestComponent),
    ));
    assert.equal(api.queryClient.getQueryCache().find({ queryKey: ['user', 'current'] }), undefined);
});
