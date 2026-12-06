import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';
import { purchaseResponseSchema } from '../coins/schemas.js';
import type { StorePurchaseService } from './store-service.js';

export const storePurchaseBodySchema = z
    .object({
        requestId: z.uuid(),
        platform: z.enum(['ios', 'android']),
        productId: z.string().trim().min(1).max(255),
        transaction: z.string().min(1).max(16384),
    })
    .strict();

export const storePurchaseResponseSchema = purchaseResponseSchema.extend({
    requestId: z.uuid(),
    replayed: z.boolean(),
    finalized: z.boolean(),
});

const appleNotificationBody = z.object({ signedPayload: z.string().min(1).max(65536) });

export const storePaymentRoutes: FastifyPluginAsync<{ service: StorePurchaseService }> = async (
    app,
    { service },
) => {
    app.post('/payments/store', async (request) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const body = storePurchaseBodySchema.parse(request.body);
        const result = await service.purchase(request.userId, body);
        return storePurchaseResponseSchema.parse({ ...result, requestId: body.requestId });
    });
};

// Server-to-server endpoints. Apple authenticates by JWS signature; Google Pub/Sub push
// authenticates with a Google-signed OIDC bearer token (see google-push-auth.ts).
export const storeNotificationRoutes: FastifyPluginAsync<{
    service: StorePurchaseService;
    apple: boolean;
    googlePush?: ((authorization: string | undefined) => Promise<void>) | undefined;
}> = async (app, { service, apple, googlePush }) => {
    if (apple) {
        app.post('/store-notifications/apple', { bodyLimit: 65536 }, async (request, reply) => {
            const body = appleNotificationBody.parse(request.body);
            await service.receiveApple(body.signedPayload);
            return reply.code(200).send({ received: true });
        });
    }
    if (googlePush) {
        app.post('/store-notifications/google', { bodyLimit: 65536 }, async (request, reply) => {
            await googlePush(request.headers.authorization);
            await service.receiveGoogle(request.body);
            return reply.code(200).send({ received: true });
        });
    }
};
