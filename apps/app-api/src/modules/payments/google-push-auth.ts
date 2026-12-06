import { createRemoteJWKSet, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';
import { verifyOidcToken } from '../auth/oidc-verifier.js';

const claimsSchema = z.object({ email: z.string(), email_verified: z.boolean().optional() });

// Pub/Sub push subscriptions can attach a Google-signed OIDC token for a chosen service account.
export function createGooglePushVerifier(options: {
    audience: string;
    serviceAccount: string;
    getKey?: JWTVerifyGetKey;
}) {
    const getKey =
        options.getKey ??
        createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'), {
            timeoutDuration: 5000,
        });
    return async function verifyPush(authorization: string | undefined): Promise<void> {
        const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(authorization ?? '');
        const denied = () =>
            new HttpError(401, 'INVALID_NOTIFICATION_AUTH', 'Authentication failed.');
        if (!match?.[1]) throw denied();
        const payload = await verifyOidcToken(
            match[1],
            getKey,
            ['accounts.google.com', 'https://accounts.google.com'],
            [options.audience],
        ).catch(() => {
            throw denied();
        });
        const claims = claimsSchema.safeParse(payload);
        if (
            !claims.success ||
            claims.data.email_verified !== true ||
            claims.data.email.toLowerCase() !== options.serviceAccount.toLowerCase()
        ) {
            throw denied();
        }
    };
}

export type GooglePushVerifier = ReturnType<typeof createGooglePushVerifier>;
