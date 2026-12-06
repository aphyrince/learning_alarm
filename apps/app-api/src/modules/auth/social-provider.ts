import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';

export const socialProviderSchema = z.enum(['apple', 'google', 'naver']);
export type SocialProviderName = z.infer<typeof socialProviderSchema>;

export const socialIdentitySchema = z
    .object({
        provider: socialProviderSchema,
        providerAccountId: z.string().trim().min(1).max(255),
        email: z.email().max(254).optional(),
        emailVerified: z.boolean().default(false),
        displayName: z.string().trim().min(1).max(64).optional(),
    })
    .strict();

export type SocialIdentity = z.infer<typeof socialIdentitySchema>;

export type SocialCredential =
    | { provider: 'apple'; idToken: string; nonce: string }
    | { provider: 'google'; idToken: string; nonce: string }
    | { provider: 'naver'; code: string; state: string };

export interface SocialProvider {
    verify(credential: SocialCredential): Promise<SocialIdentity>;
}

export function createDisabledSocialProvider(): SocialProvider {
    return {
        async verify() {
            throw new HttpError(
                404,
                'SOCIAL_PROVIDER_DISABLED',
                'This social provider is not enabled.',
            );
        },
    };
}

export function createMockSocialProvider(
    environment: 'development' | 'test' | 'production',
    identities: ReadonlyMap<string, SocialIdentity>,
): SocialProvider {
    if (environment === 'production') {
        throw new Error('Mock social authentication cannot be enabled in production.');
    }
    return {
        async verify(credential) {
            const token = credential.provider === 'naver' ? credential.code : credential.idToken;
            const identity = identities.get(token);
            if (!identity || identity.provider !== credential.provider) {
                throw new HttpError(401, 'INVALID_SOCIAL_CREDENTIAL', 'Invalid social credential.');
            }
            return socialIdentitySchema.parse(identity);
        },
    };
}
