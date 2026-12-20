import { z } from 'zod';
import { request } from '@/lib/api/request';
import { t } from '@/lib/i18n';
import { parseWith } from '@/lib/api/schema';
import { parseLoginResponse, parseUser } from '../api/session/schemas';
import { saveSession, withSessionLock } from '../api/session/session';
import { queryClient } from '../../../lib/storage/queryClient';
import { userKeys } from '../queries/user.keys';
import type { SocialProvider } from '@/features/config/schemas';
import {
    buildSocialLoginBody,
    mockCredential,
    SocialLoginError,
    type SocialChallenge,
    type SocialCredential,
} from './socialLogic';
import { getAppleCredential, getGoogleCredential, getNaverCredential } from './providers';

const challengeSchema = z.object({
    challengeId: z.string().min(1),
    proof: z.string().min(1),
    challenge: z.string().min(1),
});
const parseChallenge = parseWith<SocialChallenge>(
    challengeSchema,
    '유효하지 않은 소셜 로그인 응답입니다.',
);

async function requestChallenge(provider: SocialProvider): Promise<SocialChallenge> {
    const response = await request(`/v1/auth/social/${provider}/challenge`, { method: 'POST' });
    return parseChallenge(await response.json());
}

async function obtainCredential(
    provider: SocialProvider,
    challenge: string,
    naverClientId: string | null,
): Promise<SocialCredential> {
    if (provider === 'apple') return getAppleCredential(challenge);
    if (provider === 'google') return getGoogleCredential(challenge);
    if (!naverClientId) {
        throw new SocialLoginError('unavailable', t('social.notConfigured', { name: 'Naver' }));
    }
    return getNaverCredential(naverClientId, challenge);
}

export interface SocialLoginInput {
    provider: SocialProvider;
    // 서버가 mock 모드일 때만 개발용 자격 증명으로 로그인한다.
    mock: boolean;
    naverClientId: string | null;
}

// 이메일 로그인과 같은 방식으로 세션을 저장한다.
export async function socialLogin({ provider, mock, naverClientId }: SocialLoginInput) {
    const challenge = await requestChallenge(provider);
    const credential = mock
        ? mockCredential(provider)
        : await obtainCredential(provider, challenge.challenge, naverClientId);

    const user = await withSessionLock(async () => {
        const response = await request(`/v1/auth/social/${provider}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(buildSocialLoginBody(challenge, credential)),
        });
        const result = parseLoginResponse(await response.json());
        const user = parseUser(result.user);
        await saveSession({ token: result.token, userId: user.id, expiresAt: result.expiresAt });
        return user;
    });

    queryClient.invalidateQueries({ queryKey: userKeys.all });
    return user;
}
