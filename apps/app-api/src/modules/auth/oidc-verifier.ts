import { errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { HttpError } from '../../lib/http-error.js';

export async function verifyOidcToken(
    token: string,
    getKey: JWTVerifyGetKey,
    issuers: readonly string[],
    audiences: readonly string[],
): Promise<unknown> {
    try {
        const verified = await jwtVerify(token, getKey, {
            algorithms: ['RS256'],
            issuer: [...issuers],
            audience: [...audiences],
            requiredClaims: ['iss', 'aud', 'sub', 'exp'],
        });
        return verified.payload;
    } catch (error) {
        if (error instanceof errors.JWKSTimeout || !(error instanceof errors.JOSEError)) {
            throw new HttpError(
                503,
                'SOCIAL_PROVIDER_UNAVAILABLE',
                'Social provider is unavailable.',
            );
        }
        throw new HttpError(401, 'INVALID_SOCIAL_CREDENTIAL', 'Invalid social credential.');
    }
}
