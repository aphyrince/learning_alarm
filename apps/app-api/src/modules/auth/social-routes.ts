import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';
import { loginResponseSchema } from './schemas.js';
import { socialProviderSchema } from './social-provider.js';
import type { SocialService } from './social-service.js';

const challengeSchema = z.object({
    challengeId: z.uuid(),
    proof: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});
export const socialIdentityTokenBody = challengeSchema
    .extend({ idToken: z.string().min(1).max(16384) })
    .strict();
export const socialAppleBody = socialIdentityTokenBody.extend({
    displayName: z.string().trim().min(1).max(64).optional(),
});
export const socialCodeBody = challengeSchema
    .extend({ code: z.string().min(1).max(8192) })
    .strict();
export const socialLinkBody = z.discriminatedUnion('provider', [
    socialAppleBody.extend({ provider: z.literal('apple') }),
    socialIdentityTokenBody.extend({ provider: z.literal('google') }),
    socialCodeBody.extend({ provider: z.literal('naver') }),
]);
const challengeResponse = z.object({
    challengeId: z.uuid(),
    proof: z.string().min(1),
    challenge: z.string().min(1),
    expiresAt: z.date(),
});
const accountResponse = z.object({
    provider: z.enum(['email', 'apple', 'google', 'naver']),
    createdAt: z.date(),
});

const naverCallbackQuery = z.object({
    code: z.string().max(8192).optional(),
    state: z.string().max(256).optional(),
    error: z.string().max(100).optional(),
});
// Naver only accepts https callback URLs, so the app receives the result through this relay.
export const naverAppRedirect = 'learningalarmapp://naver-auth';

export const socialPublicRoutes: FastifyPluginAsync<{ service: SocialService }> = async (
    app,
    { service },
) => {
    app.get('/auth/social/naver/callback', async (request, reply) => {
        const query = naverCallbackQuery.parse(request.query);
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(query)) if (value) params.set(key, value);
        return reply.header('cache-control', 'no-store').redirect(`${naverAppRedirect}?${params}`);
    });
    app.post('/auth/social/:provider/challenge', async (request) => {
        const { provider } = z.object({ provider: socialProviderSchema }).parse(request.params);
        return challengeResponse.parse(await service.challenge(provider, null, request.ip));
    });
    app.post('/auth/social/:provider', async (request) => {
        const { provider } = z.object({ provider: socialProviderSchema }).parse(request.params);
        const input =
            provider === 'naver'
                ? { provider, ...socialCodeBody.parse(request.body) }
                : provider === 'apple'
                  ? { provider, ...socialAppleBody.parse(request.body) }
                  : { provider, ...socialIdentityTokenBody.parse(request.body) };
        return loginResponseSchema.parse(await service.login(input, request.ip));
    });
};

export const socialAccountRoutes: FastifyPluginAsync<{ service: SocialService }> = async (
    app,
    { service },
) => {
    app.get('/users/me/accounts', async (request) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        return (await service.listAccounts(request.userId)).map((account) =>
            accountResponse.parse(account),
        );
    });
    app.post('/users/me/accounts/:provider/challenge', async (request) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const { provider } = z.object({ provider: socialProviderSchema }).parse(request.params);
        return challengeResponse.parse(
            await service.challenge(provider, request.userId, request.ip),
        );
    });
    app.post('/users/me/accounts/link', async (request, reply) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        await service.link(request.userId, socialLinkBody.parse(request.body), request.ip);
        return reply.code(204).send();
    });
    app.delete('/users/me/accounts/:provider', async (request, reply) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const { provider } = z
            .object({ provider: z.enum(['email', 'apple', 'google', 'naver']) })
            .parse(request.params);
        await service.unlink(request.userId, provider);
        return reply.code(204).send();
    });
};
