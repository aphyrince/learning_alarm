import { createRemoteJWKSet, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';
import { verifyOidcToken } from './oidc-verifier.js';
import { socialIdentitySchema, type SocialProvider } from './social-provider.js';

const googleClaimsSchema = z.object({
    sub: z.string().trim().min(1).max(255),
    nonce: z.string().min(1).max(256),
    email: z.email().max(254).optional(),
    email_verified: z.boolean().optional(),
    name: z.string().trim().min(1).max(64).optional(),
});

export function createGoogleProvider(
    clientIds: readonly string[],
    getKey: JWTVerifyGetKey = createRemoteJWKSet(
        new URL('https://www.googleapis.com/oauth2/v3/certs'),
        {
            timeoutDuration: 5000,
        },
    ),
): SocialProvider {
    if (clientIds.length === 0 || clientIds.some((id) => !id.trim())) {
        throw new Error('At least one Google client ID is required.');
    }

    return {
        async verify(credential) {
            if (credential.provider !== 'google') {
                throw new HttpError(401, 'INVALID_SOCIAL_CREDENTIAL', 'Invalid social credential.');
            }
            const payload = await verifyOidcToken(
                credential.idToken,
                getKey,
                ['accounts.google.com', 'https://accounts.google.com'],
                clientIds,
            );
            const claims = googleClaimsSchema.safeParse(payload);
            if (!claims.success || claims.data.nonce !== credential.nonce) {
                throw new HttpError(401, 'INVALID_SOCIAL_CREDENTIAL', 'Invalid social credential.');
            }
            return socialIdentitySchema.parse({
                provider: 'google',
                providerAccountId: claims.data.sub,
                ...(claims.data.email === undefined ? {} : { email: claims.data.email }),
                ...(claims.data.name === undefined ? {} : { displayName: claims.data.name }),
                emailVerified: claims.data.email_verified === true,
            });
        },
    };
}
