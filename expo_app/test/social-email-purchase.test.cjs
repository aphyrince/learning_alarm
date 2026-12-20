const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const srcDir = path.resolve(__dirname, '../src');
const cache = new Map();

// 순수 로직 모듈만 TypeScript에서 바로 불러온다. (React Native 모듈은 불러오지 않는다)
function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const source = fs.readFileSync(fs.existsSync(`${file}.ts`) ? `${file}.ts` : path.join(file, 'index.ts'), 'utf8');
    const js = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const module = { exports: {} };
    cache.set(file, module);
    const localRequire = (id) => {
        if (id === 'zod') return require('zod');
        if (id.startsWith('@/')) return load(path.resolve(srcDir, id.slice(2)));
        if (id.startsWith('.')) {
            const base = fs.existsSync(`${file}.ts`) ? path.dirname(file) : file;
            return load(path.resolve(base, id));
        }
        throw new Error(`Unexpected import: ${id}`);
    };
    vm.runInThisContext(`(function (exports, require, module) {${js}\n})`)(
        module.exports,
        localRequire,
        module,
    );
    return module.exports;
}

const social = load(path.join(srcDir, 'features/user/social/socialLogic'));
const email = load(path.join(srcDir, 'features/user/emailVerificationLogic'));
const purchase = load(path.join(srcDir, 'features/coin/purchase/purchaseLogic'));
const config = load(path.join(srcDir, 'features/config/schemas'));

const featuresWith = (socialAuth, purchases = { mode: 'disabled' }) => ({
    ...config.disabledFeatures,
    socialAuth: { ...config.disabledFeatures.socialAuth, ...socialAuth },
    purchases,
});
const all = { apple: true, google: true, naver: true };

test('every language fills in the same parameters and messages follow the active language', () => {
    const locale = (name) => load(path.join(srcDir, `lib/i18n/locales/${name}`)).default;
    const paramsOf = (text) => [...new Set(text.match(/\{\w+\}/g))].sort();
    const ko = locale('ko');
    for (const dictionary of [locale('en'), locale('ja')]) {
        for (const [key, text] of Object.entries(ko)) {
            assert.deepEqual(paramsOf(dictionary[key]), paramsOf(text), key);
        }
    }

    const i18n = load(path.join(srcDir, 'lib/i18n'));
    i18n.setActiveLanguage('en');
    assert.match(social.socialErrorMessage({ status: 401 }), /could not be verified/);
    i18n.setActiveLanguage('ko');
});

test('feature config is parsed strictly and falls back to everything off', () => {
    assert.equal(config.disabledFeatures.socialAuth.mode, 'disabled');
    assert.equal(config.disabledFeatures.emailVerification.enabled, false);
    assert.equal(config.disabledFeatures.purchases.mode, 'disabled');
    assert.deepEqual(config.parseFeatures(config.disabledFeatures), config.disabledFeatures);
    assert.throws(() => config.parseFeatures({ socialAuth: {} }), /기능 설정/);
    assert.throws(
        () => config.parseFeatures({ ...config.disabledFeatures, purchases: { mode: 'free' } }),
        /기능 설정/,
    );
});

test('social buttons only appear when the server enables them and the device can use them', () => {
    const clients = { googleClientId: 'id.apps.googleusercontent.com' };
    assert.deepEqual(social.listSocialOptions(config.disabledFeatures, 'ios', clients), []);

    const live = featuresWith({ mode: 'live', providers: all, naverClientId: 'naver-id' });
    assert.deepEqual(social.listSocialOptions(live, 'ios', clients).map((o) => o.provider), ['apple', 'google', 'naver']);
    assert.deepEqual(social.listSocialOptions(live, 'android', clients).map((o) => o.provider), ['google', 'naver']);
    assert.deepEqual(social.listSocialOptions(live, 'android', {}).map((o) => o.provider), ['naver']);
    assert.deepEqual(social.listSocialOptions(live, 'web', clients), []);
    assert.ok(social.listSocialOptions(live, 'ios', clients).every((option) => !option.mock));

    const limited = featuresWith({
        mode: 'live', providers: { apple: false, google: true, naver: false }, naverClientId: 'naver-id',
    });
    assert.deepEqual(social.listSocialOptions(limited, 'ios', clients).map((o) => o.provider), ['google']);
    const noNaverId = featuresWith({ mode: 'live', providers: all, naverClientId: null });
    assert.ok(!social.listSocialOptions(noNaverId, 'ios', clients).some((o) => o.provider === 'naver'));
});

test('mock mode offers development logins that use the server mock credentials', () => {
    const mock = featuresWith({ mode: 'mock', providers: all });
    const options = social.listSocialOptions(mock, 'ios', {});
    assert.deepEqual(options.map((o) => o.provider), ['apple', 'google', 'naver']);
    assert.ok(options.every((o) => o.mock && o.label.startsWith('개발용')));
    assert.deepEqual(social.mockCredential('apple'), { kind: 'idToken', idToken: 'development-apple' });
    assert.deepEqual(social.mockCredential('naver'), { kind: 'code', code: 'development-naver' });
});

test('social login bodies match what the server schemas accept', () => {
    const challenge = { challengeId: 'id', proof: 'p', challenge: 'c' };
    assert.deepEqual(
        social.buildSocialLoginBody(challenge, { kind: 'idToken', idToken: 't', displayName: '홍길동' }),
        { challengeId: 'id', proof: 'p', challenge: 'c', idToken: 't', displayName: '홍길동' },
    );
    assert.deepEqual(social.buildSocialLoginBody(challenge, { kind: 'idToken', idToken: 't' }), {
        challengeId: 'id', proof: 'p', challenge: 'c', idToken: 't',
    });
    assert.deepEqual(social.buildSocialLoginBody(challenge, { kind: 'code', code: 'x' }), {
        challengeId: 'id', proof: 'p', challenge: 'c', code: 'x',
    });
    assert.equal(social.appleDisplayName({ familyName: '홍', givenName: '길동' }), '홍길동');
    assert.equal(social.appleDisplayName({ familyName: null, givenName: null }), undefined);
    assert.equal(social.appleDisplayName(null), undefined);
    assert.equal(social.appleDisplayName({ givenName: 'a'.repeat(80) }).length, 64);
});

test('Google and Naver flows build the redirect and authorize URLs the server expects', () => {
    assert.equal(
        social.googleRedirectUri('ios', '123-abc.apps.googleusercontent.com', undefined),
        'com.googleusercontent.apps.123-abc:/oauthredirect',
    );
    assert.equal(social.googleRedirectUri('ios', 'not-a-google-id', undefined), null);
    assert.equal(social.googleRedirectUri('android', 'x', 'com.example.app'), 'com.example.app:/oauthredirect');
    assert.equal(social.googleRedirectUri('android', 'x', undefined), null);
    assert.equal(social.googleRedirectUri('web', 'x', 'p'), null);

    const url = new URL(social.naverAuthorizeUrl('naver-id', 'https://api.example.test/', 'state-1'));
    assert.equal(url.origin + url.pathname, 'https://nid.naver.com/oauth2.0/authorize');
    assert.equal(url.searchParams.get('client_id'), 'naver-id');
    assert.equal(url.searchParams.get('state'), 'state-1');
    assert.equal(url.searchParams.get('redirect_uri'), 'https://api.example.test/v1/auth/social/naver/callback');
});

test('Naver callback rejects mismatched state, errors and missing codes', () => {
    assert.equal(social.parseNaverCallback('learningalarmapp://naver-auth?code=abc&state=s1', 's1'), 'abc');
    assert.throws(() => social.parseNaverCallback('learningalarmapp://naver-auth?code=abc&state=other', 's1'), { kind: 'failed' });
    assert.throws(() => social.parseNaverCallback('learningalarmapp://naver-auth?state=s1', 's1'), { kind: 'failed' });
    assert.throws(() => social.parseNaverCallback('learningalarmapp://naver-auth?error=access_denied', 's1'), { kind: 'cancelled' });
});

test('social errors are explained except user cancellation', () => {
    assert.equal(social.socialErrorMessage(new social.SocialLoginError('cancelled', 'x')), null);
    assert.equal(social.socialErrorMessage(new social.SocialLoginError('unavailable', '사용 불가')), '사용 불가');
    assert.match(social.socialErrorMessage({ status: 401 }), /인증에 실패/);
    assert.match(social.socialErrorMessage({ status: 404 }), /사용할 수 없습니다/);
    assert.match(social.socialErrorMessage(new Error('boom')), /실패/);
});

test('verification code input keeps digits only and enforces the server length', () => {
    assert.equal(email.sanitizeCode('12a 3-4567890', 6), '123456');
    assert.equal(email.isCodeComplete('123456', 6), true);
    assert.equal(email.isCodeComplete('12345', 6), false);
    assert.equal(email.isCodeComplete('12345a', 6), false);
});

test('resend cooldown counts down in whole seconds and never goes negative', () => {
    assert.equal(email.cooldownSecondsLeft(60_000, 0), 60);
    assert.equal(email.cooldownSecondsLeft(60_000, 59_001), 1);
    assert.equal(email.cooldownSecondsLeft(60_000, 61_000), 0);
    assert.equal(email.formatCountdown(65), '1:05');
    assert.equal(email.formatCountdown(9), '0:09');
});

test('verification errors map server codes to Korean messages', () => {
    assert.match(email.verifyCodeErrorMessage({ status: 400, code: 'INVALID_EMAIL_CODE' }), /올바르지 않거나 만료/);
    assert.match(email.verifyCodeErrorMessage({ status: 429, code: 'TOO_MANY_CODE_ATTEMPTS' }), /너무 많이 틀렸습니다/);
    assert.match(email.verifyCodeErrorMessage({ status: 401 }), /로그인/);
    assert.equal(email.isResendCooldown({ status: 429, code: 'RESEND_COOLDOWN' }), true);
    assert.equal(email.isResendCooldown({ status: 429, code: 'RATE_LIMITED' }), false);
    assert.match(email.sendCodeErrorMessage({ status: 429, code: 'RESEND_COOLDOWN' }), /이미 보냈습니다/);
    assert.match(email.sendCodeErrorMessage({ status: 503 }), /보낼 수 없습니다/);
});

test('store purchases are used only for sandbox and live modes', () => {
    assert.equal(purchase.usesStorePurchase('sandbox'), true);
    assert.equal(purchase.usesStorePurchase('live'), true);
    assert.equal(purchase.usesStorePurchase('mock'), false);
    assert.equal(purchase.usesStorePurchase('disabled'), false);
    const product = { productId: 'coin_100', appleProductId: 'apple.100', googleProductId: 'google.100' };
    assert.equal(purchase.storeProductIdFor(product, 'ios'), 'apple.100');
    assert.equal(purchase.storeProductIdFor(product, 'android'), 'google.100');
    assert.equal(purchase.storeProductIdFor(product, 'web'), null);
});

test('purchase errors hide cancellation and explain store and server failures', () => {
    assert.equal(purchase.purchaseErrorMessage({ code: 'user-cancelled' }), null);
    assert.equal(purchase.purchaseErrorMessage({ userCancelled: true }), null);
    assert.equal(purchase.purchaseErrorMessage(new purchase.PurchaseError('cancelled', 'x')), null);
    assert.match(purchase.purchaseErrorMessage({ code: 'deferred-payment' }), /승인 대기/);
    assert.match(purchase.purchaseErrorMessage({ code: 'network-error' }), /네트워크/);
    assert.match(purchase.purchaseErrorMessage({ status: 409, code: 'PURCHASE_PENDING' }), /승인 대기/);
    assert.match(purchase.purchaseErrorMessage({ status: 409, code: 'PURCHASE_NOT_VALID' }), /환불/);
    assert.match(purchase.purchaseErrorMessage({ status: 409, code: 'COIN_BALANCE_LIMIT' }), /한도/);
    assert.match(purchase.purchaseErrorMessage({ status: 403, code: 'STORE_ACCOUNT_MISMATCH' }), /다른 계정/);
    assert.match(purchase.purchaseErrorMessage(new purchase.PurchaseError('unavailable', 'Expo Go 안내')), /Expo Go/);
    assert.match(purchase.purchaseErrorMessage(new Error('boom')), /실패/);
    assert.equal(purchase.canFinishWithoutCredit({ status: 409, code: 'PURCHASE_NOT_VALID' }), true);
    assert.equal(purchase.canFinishWithoutCredit({ status: 409, code: 'PURCHASE_PENDING' }), false);
    assert.equal(purchase.canFinishWithoutCredit({ status: 503, code: 'STORE_PROVIDER_UNAVAILABLE' }), false);
});

test('purchase requests tag the account with the server user id exactly as the server verifies it', () => {
    const userId = '3d7ab471-27e8-47d8-a81d-a919c8fb9289';
    assert.deepEqual(purchase.buildPurchaseRequest('ios', 'ios.coin100', userId), {
        apple: { sku: 'ios.coin100', appAccountToken: userId, quantity: 1 },
    });
    assert.deepEqual(purchase.buildPurchaseRequest('android', 'android.coin100', userId), {
        google: { skus: ['android.coin100'], obfuscatedAccountId: userId },
    });
});

test('only confirmed store transactions with a token are sent to the server', () => {
    assert.deepEqual(
        purchase.toStoreTransaction({ productId: 'ios.coin100', purchaseToken: 'jws', purchaseState: 'purchased' }),
        { productId: 'ios.coin100', token: 'jws' },
    );
    assert.equal(purchase.toStoreTransaction({ productId: 'ios.coin100', purchaseToken: 'jws', purchaseState: 'pending' }), null);
    assert.equal(purchase.toStoreTransaction({ productId: 'ios.coin100', purchaseToken: '' }), null);
    assert.equal(purchase.toStoreTransaction({ purchaseToken: 'jws' }), null);
});

test('the request id is a stable UUID derived from the store transaction', () => {
    const id = purchase.stableRequestId('ios:signed-jws-1');
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(purchase.stableRequestId('ios:signed-jws-1'), id);
    assert.notEqual(purchase.stableRequestId('ios:signed-jws-2'), id);
    assert.notEqual(purchase.stableRequestId('android:signed-jws-1'), id);
});
