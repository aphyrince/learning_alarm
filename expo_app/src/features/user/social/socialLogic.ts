import { t, type TranslationKey } from '@/lib/i18n';
import type { Features, SocialProvider } from '@/features/config/schemas';

export interface SocialOption {
    provider: SocialProvider;
    label: string;
    // 서버가 mock 모드일 때만 만드는 개발용 로그인
    mock: boolean;
}

export interface SocialChallenge {
    challengeId: string;
    proof: string;
    challenge: string;
}

export type SocialCredential =
    | { kind: 'idToken'; idToken: string; displayName?: string }
    | { kind: 'code'; code: string };

const labelKeys: Record<SocialProvider, TranslationKey> = {
    apple: 'social.apple',
    google: 'social.google',
    naver: 'social.naver',
};

// 서버 mock 소셜 공급자가 등록해 둔 개발용 자격 증명.
export const mockSocialTokens: Record<SocialProvider, string> = {
    apple: 'development-apple',
    google: 'development-google',
    naver: 'development-naver',
};

export const NAVER_APP_REDIRECT = 'learningalarmapp://naver-auth';

export class SocialLoginError extends Error {
    constructor(
        readonly kind: 'cancelled' | 'unavailable' | 'failed',
        message: string,
    ) {
        super(message);
        this.name = 'SocialLoginError';
    }
}

// 서버 설정과 이 기기에서 실제로 쓸 수 있는 조건을 함께 만족하는 로그인 수단만 고른다.
export function listSocialOptions(
    features: Features,
    platform: string,
    clients: { googleClientId?: string | undefined },
): SocialOption[] {
    const { mode, providers, naverClientId } = features.socialAuth;
    if (mode === 'disabled') return [];
    const options: SocialOption[] = [];
    const add = (provider: SocialProvider, usable: boolean) => {
        if (!providers[provider]) return;
        const label = t(labelKeys[provider]);
        if (mode === 'mock') options.push({ provider, label: t('social.mock', { label }), mock: true });
        else if (usable) options.push({ provider, label, mock: false });
    };
    add('apple', platform === 'ios');
    add('google', (platform === 'ios' || platform === 'android') && !!clients.googleClientId);
    add('naver', platform !== 'web' && !!naverClientId);
    return options;
}

export function buildSocialLoginBody(challenge: SocialChallenge, credential: SocialCredential) {
    const base = {
        challengeId: challenge.challengeId,
        proof: challenge.proof,
        challenge: challenge.challenge,
    };
    if (credential.kind === 'code') return { ...base, code: credential.code };
    return {
        ...base,
        idToken: credential.idToken,
        ...(credential.displayName ? { displayName: credential.displayName } : {}),
    };
}

export function mockCredential(provider: SocialProvider): SocialCredential {
    return provider === 'naver'
        ? { kind: 'code', code: mockSocialTokens.naver }
        : { kind: 'idToken', idToken: mockSocialTokens[provider] };
}

// 서버는 이름을 64자까지만 허용한다. Apple은 최초 로그인에만 이름을 준다.
export function appleDisplayName(
    fullName: { givenName?: string | null; familyName?: string | null } | null | undefined,
): string | undefined {
    const name = [fullName?.familyName, fullName?.givenName]
        .filter((part): part is string => !!part?.trim())
        .join('')
        .trim();
    return name ? name.slice(0, 64) : undefined;
}

// 네이버 콜백(앱 URL 스킴)에서 code를 꺼낸다. state가 다르면 다른 요청의 응답이므로 거부한다.
export function parseNaverCallback(url: string, expectedState: string): string {
    const query = url.split('#')[0]?.split('?')[1] ?? '';
    const params = new URLSearchParams(query);
    if (params.get('error')) {
        throw new SocialLoginError('cancelled', t('social.cancelled', { name: 'Naver' }));
    }
    const code = params.get('code');
    if (!code || params.get('state') !== expectedState) {
        throw new SocialLoginError('failed', t('social.invalidResponse', { name: 'Naver' }));
    }
    return code;
}

// 구글 설치형 앱(iOS/Android) 클라이언트는 사용자 지정 스킴 리디렉션을 쓴다.
export function googleRedirectUri(
    platform: string,
    clientId: string,
    androidPackage: string | undefined,
): string | null {
    if (platform === 'ios') {
        const suffix = '.apps.googleusercontent.com';
        if (!clientId.endsWith(suffix)) return null;
        return `com.googleusercontent.apps.${clientId.slice(0, -suffix.length)}:/oauthredirect`;
    }
    if (platform === 'android' && androidPackage) return `${androidPackage}:/oauthredirect`;
    return null;
}

export function naverAuthorizeUrl(clientId: string, apiUrl: string, state: string): string {
    const redirectUri = `${apiUrl.replace(/\/+$/, '')}/v1/auth/social/naver/callback`;
    const params = new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        redirect_uri: redirectUri,
        state,
    });
    return `https://nid.naver.com/oauth2.0/authorize?${params}`;
}

export function socialErrorMessage(error: unknown): string | null {
    if (error instanceof SocialLoginError) {
        if (error.kind === 'cancelled') return null;
        return error.message;
    }
    const status = (error as { status?: unknown } | null)?.status;
    if (status === 401) return t('social.unauthorized');
    if (status === 429) return t('common.tooManyRequests');
    if (status === 404 || status === 503) return t('social.unavailable');
    return t('social.failed');
}
