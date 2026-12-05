import { createHash, randomBytes } from 'node:crypto';
import { HttpError } from '../../lib/http-error.js';
import type { AuthRepository } from './repository.js';
import type { AuthService } from './service.js';
import type { SocialRepository } from './social-repository.js';
import type { SocialCredential, SocialProvider, SocialProviderName } from './social-provider.js';

type ChallengeInput = {
    challengeId: string;
    proof: string;
    challenge: string;
};
type LoginInput = ChallengeInput &
    (
        | { provider: 'apple'; idToken: string; displayName?: string | undefined }
        | { provider: 'google'; idToken: string }
        | { provider: 'naver'; code: string }
    );
type ProviderName = SocialProviderName | 'email';

function hash(value: string): string {
    return createHash('sha256').update(value).digest('hex');
}

export function createSocialService(options: {
    repository: SocialRepository;
    authRepository: AuthRepository;
    authService: AuthService;
    providers: Record<SocialProviderName, SocialProvider>;
    now?: () => Date;
}) {
    const now = options.now ?? (() => new Date());

    async function rateLimit(key: string) {
        if (
            !(await options.authRepository.consumeRateLimit(hash(key), 30, 10 * 60 * 1000, now()))
        ) {
            throw new HttpError(429, 'RATE_LIMITED', 'Too many authentication attempts.');
        }
    }

    async function challenge(provider: SocialProviderName, userId: string | null, ip: string) {
        await rateLimit(`social-challenge:${ip}`);
        const proof = randomBytes(32).toString('base64url');
        const challengeValue = randomBytes(32).toString('base64url');
        const expiresAt = new Date(now().getTime() + 5 * 60 * 1000);
        const challengeId = await options.repository.createChallenge({
            provider,
            purpose: userId === null ? 'login' : 'link',
            userId,
            proofHash: hash(proof),
            challengeHash: hash(challengeValue),
            expiresAt,
        });
        return { challengeId, proof, challenge: challengeValue, expiresAt };
    }

    async function verify(input: LoginInput, userId: string | null, ip: string) {
        await rateLimit(`social-verify:${ip}`);
        const consumed = await options.repository.consumeChallenge({
            id: input.challengeId,
            provider: input.provider,
            purpose: userId === null ? 'login' : 'link',
            userId,
            proofHash: hash(input.proof),
            challengeHash: hash(input.challenge),
            now: now(),
        });
        if (!consumed)
            throw new HttpError(
                401,
                'INVALID_CHALLENGE',
                'Invalid or expired authentication challenge.',
            );
        const credential: SocialCredential =
            input.provider === 'naver'
                ? { provider: 'naver', code: input.code, state: input.challenge }
                : { provider: input.provider, idToken: input.idToken, nonce: input.challenge };
        const identity = await options.providers[input.provider].verify(credential);
        if (identity.provider !== input.provider) {
            throw new HttpError(
                502,
                'INVALID_SOCIAL_RESPONSE',
                'Social provider returned an invalid response.',
            );
        }
        return input.provider === 'apple' && input.displayName !== undefined
            ? { ...identity, displayName: input.displayName }
            : identity;
    }

    return {
        challenge,
        async login(input: LoginInput, ip: string) {
            const identity = await verify(input, null, ip);
            const user = await options.repository.findOrCreateUser(identity);
            return options.authService.issueSession(user);
        },
        async link(userId: string, input: LoginInput, ip: string) {
            const identity = await verify(input, userId, ip);
            await options.repository.linkAccount(userId, identity);
        },
        listAccounts(userId: string) {
            return options.repository.listAccounts(userId);
        },
        unlink(userId: string, provider: ProviderName) {
            return options.repository.unlinkAccount(userId, provider);
        },
    };
}

export type SocialService = ReturnType<typeof createSocialService>;
