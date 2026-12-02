import assert from 'node:assert/strict';
import { test } from 'node:test';
import Fastify from 'fastify';
import { revenueCatWebhookRoutes } from '../dist/modules/payments/webhook.js';
import { classifyRevenueCatEvent } from '../dist/modules/payments/classify.js';

test('RevenueCat webhook authenticates separately and rejects invalid envelopes', async (t) => {
    const app = Fastify({ logger: false });
    const events = [];
    const authorization = `Bearer ${'s'.repeat(40)}`;
    app.register(revenueCatWebhookRoutes, {
        prefix: '/v1', authorization,
        service: { async receive(event) { events.push(event); } },
    });

    t.after(() => app.close());
    const body = {
        api_version: '1.0',
        event: { id: 'event-1', type: 'TEST', event_timestamp_ms: 1760000000000, subscriber_attributes: { secret: 'private' } },
    };
    const unauthorized = await app.inject({ method: 'POST', url: '/v1/webhooks/revenuecat', payload: body });
    assert.equal(unauthorized.statusCode, 401);
    const valid = await app.inject({
        method: 'POST', url: '/v1/webhooks/revenuecat', headers: { authorization }, payload: body,
    });

    assert.equal(valid.statusCode, 200);
    assert.equal(events.length, 1);
    assert.equal(events[0].event.subscriber_attributes, undefined);
    const invalid = await app.inject({
        method: 'POST', url: '/v1/webhooks/revenuecat', headers: { authorization },
        payload: { api_version: '2.0', event: body.event },
    });
    assert.notEqual(invalid.statusCode, 200);
    assert.equal(events.length, 1);
});

test('only mapped sandbox consumable purchases and explicit refunds are eligible', () => {
    const event = {
        id: 'event-2',
        type: 'NON_RENEWING_PURCHASE',
        event_timestamp_ms: 1760000000000,
        purchased_at_ms: 1760000000000,
        app_id: 'app-1',
        environment: 'SANDBOX',
        store: 'APP_STORE',
        transaction_id: 'transaction-1',
        product_id: 'store-product',
        app_user_id: '3d7ab471-27e8-47d8-a81d-a919c8fb9289',
    };
    const allowed = new Set(['app-1']);
    assert.equal(classifyRevenueCatEvent(event, allowed).kind, 'purchase');
    assert.equal(classifyRevenueCatEvent({ ...event, environment: 'PRODUCTION' }, allowed).kind, 'review');
    assert.equal(classifyRevenueCatEvent({ ...event, app_user_id: '$RCAnonymousID:abc' }, allowed).kind, 'review');
    assert.equal(classifyRevenueCatEvent({ ...event, aliases: ['other-user'] }, allowed).kind, 'review');
    assert.equal(classifyRevenueCatEvent({ ...event, purchased_at_ms: event.event_timestamp_ms + 301000 }, allowed).kind, 'review');
    assert.equal(classifyRevenueCatEvent({ ...event, type: 'CANCELLATION', cancel_reason: 'UNSUBSCRIBE' }, allowed).kind, 'review');
    assert.equal(classifyRevenueCatEvent({ ...event, type: 'CANCELLATION', cancel_reason: 'CUSTOMER_SUPPORT' }, allowed).kind, 'refund');
    assert.equal(classifyRevenueCatEvent({ ...event, type: 'TRANSFER' }, allowed).kind, 'review');
});
