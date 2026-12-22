import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type * as AppleAuthentication from 'expo-apple-authentication';
import type * as AuthSession from 'expo-auth-session';
import type * as WebBrowser from 'expo-web-browser';
import { t } from '@/lib/i18n';
import {
    appleDisplayName,
    googleRedirectUri,
    naverAuthorizeUrl,
    NAVER_APP_REDIRECT,
    parseNaverCallback,
    SocialLoginError,
    type SocialCredential,
} from './socialLogic';

// 네이티브 모듈이 없는 빌드(Expo Go, 오래된 개발 빌드)에서도 앱이 죽지 않도록 사용할 때 불러온다.
function loadModule<T>(load: () => T, name: string): T {
    try {
        return load();
    } catch {
        throw new SocialLoginError('unavailable', t('social.moduleMissing', { name }));
    }
}

export function googleClientId(): string | undefined {
    if (Platform.OS === 'ios') return process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || undefined;
    if (Platform.OS === 'android') {
        return process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || undefined;
    }
    return undefined;
}

// 서버가 준 challenge를 Apple nonce로 넣어, 서버가 토큰의 nonce 클레임과 대조한다.
export async function getAppleCredential(nonce: string): Promise<SocialCredential> {
    const apple = loadModule(
        () => require('expo-apple-authentication') as typeof AppleAuthentication,
        'Apple',
    );
    if (Platform.OS !== 'ios' || !(await apple.isAvailableAsync())) {
        throw new SocialLoginError('unavailable', t('social.deviceUnsupported', { name: 'Apple' }));
    }
    try {
        const credential = await apple.signInAsync({
            requestedScopes: [
                apple.AppleAuthenticationScope.FULL_NAME,
                apple.AppleAuthenticationScope.EMAIL,
            ],
            nonce,
        });
        if (!credential.identityToken) {
            throw new SocialLoginError('failed', t('social.invalidResponse', { name: 'Apple' }));
        }
        const displayName = appleDisplayName(credential.fullName);
        return {
            kind: 'idToken',
            idToken: credential.identityToken,
            ...(displayName ? { displayName } : {}),
        };
    } catch (error) {
        if ((error as { code?: unknown } | null)?.code === 'ERR_REQUEST_CANCELED') {
            throw new SocialLoginError('cancelled', t('social.cancelled', { name: 'Apple' }));
        }
        throw error;
    }
}

const googleDiscovery = {
    authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenEndpoint: 'https://oauth2.googleapis.com/token',
};

// 설치형 클라이언트 + PKCE 코드 흐름. 교환한 id_token의 nonce가 서버 challenge와 같아야 한다.
export async function getGoogleCredential(nonce: string): Promise<SocialCredential> {
    const clientId = googleClientId();
    const redirectUri =
        clientId === undefined
            ? null
            : googleRedirectUri(Platform.OS, clientId, Constants.expoConfig?.android?.package);
    if (!clientId || !redirectUri) {
        throw new SocialLoginError('unavailable', t('social.notConfigured', { name: 'Google' }));
    }
    const session = loadModule(
        () => require('expo-auth-session') as typeof AuthSession,
        'Google',
    );
    const request = new session.AuthRequest({
        clientId,
        redirectUri,
        responseType: session.ResponseType.Code,
        scopes: ['openid', 'profile', 'email'],
        usePKCE: true,
        extraParams: { nonce },
    });
    const result = await request.promptAsync(googleDiscovery);
    if (result.type === 'cancel' || result.type === 'dismiss') {
        throw new SocialLoginError('cancelled', t('social.cancelled', { name: 'Google' }));
    }
    if (result.type !== 'success' || !result.params.code) {
        throw new SocialLoginError('failed', t('social.providerFailed', { name: 'Google' }));
    }
    const token = await session.exchangeCodeAsync(
        {
            clientId,
            redirectUri,
            code: result.params.code,
            extraParams: { code_verifier: request.codeVerifier ?? '' },
        },
        googleDiscovery,
    );
    if (!token.idToken) {
        throw new SocialLoginError('failed', t('social.invalidResponse', { name: 'Google' }));
    }
    return { kind: 'idToken', idToken: token.idToken };
}

// 네이버는 https 콜백만 허용하므로 서버 중계 URL을 거쳐 앱 URL 스킴으로 돌아온다.
export async function getNaverCredential(
    clientId: string,
    state: string,
): Promise<SocialCredential> {
    const apiUrl = process.env.EXPO_PUBLIC_API_URL;
    if (!apiUrl) throw new SocialLoginError('unavailable', t('social.notConfigured', { name: 'Naver' }));
    const browser = loadModule(
        () => require('expo-web-browser') as typeof WebBrowser,
        'Naver',
    );
    const result = await browser.openAuthSessionAsync(
        naverAuthorizeUrl(clientId, apiUrl, state),
        NAVER_APP_REDIRECT,
    );
    if (result.type !== 'success') {
        throw new SocialLoginError('cancelled', t('social.cancelled', { name: 'Naver' }));
    }
    return { kind: 'code', code: parseNaverCallback(result.url, state) };
}
