import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';
import { socialIdentitySchema, type SocialProvider } from './social-provider.js';

const appleClaimsSchema = z.object({
    sub: z.string().trim().min(1).max(255),
    nonce: z.string().min(1).max(256),
    email: z.email().max(254).optional(),
    email_verified: z.union([z.boolean(), z.literal('true'), z.literal('false')]).optional(),
});

export function createAppleProvider(
    clientIds: readonly string[],
    getKey: JWTVerifyGetKey = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'), {
        timeoutDuration: 5000,
    }),
): SocialProvider {
    if (clientIds.length === 0 || clientIds.some((id) => !id.trim())) {
        throw new Error('At least one Apple client ID is required.');
    }

    return {
        async verify(credential) {
            if (credential.provider !== 'apple') {
                throw new HttpError(401, 'INVALID_SOCIAL_CREDENTIAL', 'Invalid social credential.');
            }

            let payload: unknown;
            try {
                const verified = await jwtVerify(credential.idToken, getKey, {
                    algorithms: ['RS256'],
                    issuer: 'https://appleid.apple.com',
                    audience: [...clientIds],
                    requiredClaims: ['iss', 'aud', 'sub', 'exp'],
                });
                payload = verified.payload;
            } catch (error) {
                if (error instanceof errors.JWKSTimeout || !(error instanceof errors.JOSEError)) {
                    throw new HttpError(503, 'SOCIAL_PROVIDER_UNAVAILABLE', 'Social provider is unavailable.');
                }
                throw new HttpError(401, 'INVALID_SOCIAL_CREDENTIAL', 'Invalid social credential.');
            }

            const claims = appleClaimsSchema.safeParse(payload);
            if (!claims.success || claims.data.nonce !== credential.nonce) {
                throw new HttpError(401, 'INVALID_SOCIAL_CREDENTIAL', 'Invalid social credential.');
            }

            return socialIdentitySchema.parse({
                provider: 'apple',
                providerAccountId: claims.data.sub,
                ...(claims.data.email === undefined ? {} : { email: claims.data.email }),
                emailVerified: claims.data.email_verified === true || claims.data.email_verified === 'true',
            });
        },
    };
}
