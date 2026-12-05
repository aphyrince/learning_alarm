import { timingSafeEqual } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';

const text = z.string().min(1).max(255);
const optionalText = text.nullable().optional();
const timestamp = z.number().int().min(0).max(4102444800000);

export const revenueCatWebhookSchema = z.object({
    api_version: z.literal('1.0'),
    event: z.object({
        id: text,
        type: z.string().min(1).max(100),
        event_timestamp_ms: timestamp,
        app_id: optionalText,
        environment: optionalText,
        store: optionalText,
        transaction_id: optionalText,
        original_transaction_id: optionalText,
        product_id: optionalText,
        app_user_id: optionalText,
        original_app_user_id: optionalText,
        aliases: z.array(text).max(100).nullable().optional(),
        purchased_at_ms: timestamp.nullable().optional(),
        cancel_reason: optionalText,
        currency: z
            .string()
            .regex(/^[A-Z]{3}$/)
            .nullable()
            .optional(),
        price_in_purchased_currency: z.number().finite().nullable().optional(),
        quantity: z.number().int().min(1).max(100).optional(),
        transferred_from: z.array(text).max(100).optional(),
        transferred_to: z.array(text).max(100).optional(),
    }),
});

export type RevenueCatWebhook = z.infer<typeof revenueCatWebhookSchema>;

export interface RevenueCatWebhookService {
    receive(event: RevenueCatWebhook): Promise<void>;
}

function matchesSecret(actual: string | undefined, expected: string): boolean {
    const supplied = Buffer.from(actual ?? '', 'utf8');
    const secret = Buffer.from(expected, 'utf8');
    return supplied.length === secret.length && timingSafeEqual(supplied, secret);
}

export const revenueCatWebhookRoutes: FastifyPluginAsync<{
    authorization: string;
    service: RevenueCatWebhookService;
}> = async (app, { authorization, service }) => {
    if (authorization.length < 32)
        throw new Error('RevenueCat webhook authorization must be at least 32 characters.');
    app.post('/webhooks/revenuecat', { bodyLimit: 65536 }, async (request, reply) => {
        if (!matchesSecret(request.headers.authorization, authorization)) {
            throw new HttpError(401, 'INVALID_WEBHOOK_AUTH', 'Webhook authentication failed.');
        }
        const event = revenueCatWebhookSchema.parse(request.body);
        await service.receive(event);
        return reply.code(200).send({ received: true });
    });
};
