import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';
import { socialIdentitySchema, type SocialProvider } from './social-provider.js';

const tokenSchema = z.object({
    access_token: z.string().min(1).max(8192),
    token_type: z.string().refine((value) => value.toLowerCase() === 'bearer'),
});
const profileSchema = z.object({
    resultcode: z.literal('00'),
    response: z.object({
        id: z.string().trim().min(1).max(255),
        email: z.email().max(254).optional(),
        name: z.string().trim().min(1).max(64).optional(),
    }),
});

export function createNaverProvider(options: {
    clientId: string;
    clientSecret: string;
    fetch?: typeof fetch;
    timeoutMs?: number;
}): SocialProvider {
    if (!options.clientId.trim() || !options.clientSecret.trim()) {
        throw new Error('Naver client ID and secret are required.');
    }
    const fetcher = options.fetch ?? fetch;
    const timeoutMs = options.timeoutMs ?? 5000;

    async function request(url: string, init: RequestInit): Promise<unknown> {
        let response: Response;
        try {
            response = await fetcher(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
        } catch {
            throw new HttpError(
                503,
                'SOCIAL_PROVIDER_UNAVAILABLE',
                'Social provider is unavailable.',
            );
        }
        if (!response.ok) {
            if (response.status === 429 || response.status >= 500) {
                throw new HttpError(
                    503,
                    'SOCIAL_PROVIDER_UNAVAILABLE',
                    'Social provider is unavailable.',
                );
            }
            throw new HttpError(401, 'INVALID_SOCIAL_CREDENTIAL', 'Invalid social credential.');
        }
        try {
            return (await response.json()) as unknown;
        } catch {
            throw new HttpError(
                502,
                'INVALID_SOCIAL_RESPONSE',
                'Social provider returned an invalid response.',
            );
        }
    }

    return {
        async verify(credential) {
            if (credential.provider !== 'naver' || !credential.code || !credential.state) {
                throw new HttpError(401, 'INVALID_SOCIAL_CREDENTIAL', 'Invalid social credential.');
            }
            const body = new URLSearchParams({
                grant_type: 'authorization_code',
                client_id: options.clientId,
                client_secret: options.clientSecret,
                code: credential.code,
                state: credential.state,
            });
            const tokenResponse = await request('https://nid.naver.com/oauth2.0/token', {
                method: 'POST',
                headers: { 'content-type': 'application/x-www-form-urlencoded' },
                body,
            });
            const token = tokenSchema.safeParse(tokenResponse);
            if (!token.success) {
                throw new HttpError(401, 'INVALID_SOCIAL_CREDENTIAL', 'Invalid social credential.');
            }
            const profileResponse = await request('https://openapi.naver.com/v1/nid/me', {
                headers: { authorization: `Bearer ${token.data.access_token}` },
            });
            const profile = profileSchema.safeParse(profileResponse);
            if (!profile.success) {
                throw new HttpError(
                    502,
                    'INVALID_SOCIAL_RESPONSE',
                    'Social provider returned an invalid response.',
                );
            }
            return socialIdentitySchema.parse({
                provider: 'naver',
                providerAccountId: profile.data.response.id,
                ...(profile.data.response.email === undefined
                    ? {}
                    : { email: profile.data.response.email }),
                ...(profile.data.response.name === undefined
                    ? {}
                    : { displayName: profile.data.response.name }),
                emailVerified: false,
            });
        },
    };
}
