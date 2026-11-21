const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const apiDir = path.resolve(__dirname, '../src/features/user/api');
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
} = {}) {
    const modules = new Map();
    const storage = new Map();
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
        if (modules.has(name)) return modules.get(name).exports;
        const source = fs.readFileSync(path.join(apiDir, `${name}.ts`), 'utf8');
        const js = ts.transpileModule(source, {
            compilerOptions: {
                module: ts.ModuleKind.CommonJS,
                target: ts.ScriptTarget.ES2022,
            },
        }).outputText;
        const module = { exports: {} };
        modules.set(name, module);
        const requireModule = (id) => {
            if (id === 'expo-secure-store') return secureStore;
            if (id === 'react-native') return { Platform: { OS: platform } };
            if (id === 'zod') return require('zod');
            if (id.startsWith('./')) return load(id.slice(2));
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

test('logout sends token and clears storage only after success or 401', async () => {
    const api = createApi();
    api.setFetch(async () => loginResponse());
    await api.login('test', 'password1');
    api.setFetch(async () => {
        throw new Error('offline');
    });
    await assert.rejects(api.logout(), /offline/);
    assert.equal(api.storage.size, 1);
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
