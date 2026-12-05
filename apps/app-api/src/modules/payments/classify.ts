import { z } from 'zod';
import type { RevenueCatWebhook } from './webhook.js';

type Event = RevenueCatWebhook['event'];
type Store = 'APP_STORE' | 'PLAY_STORE';
type Action = 'purchase' | 'refund' | 'refund_reversed';

export type RevenueCatDecision =
    | { kind: 'ignored'; reason: string }
    | { kind: 'review'; reason: string }
    | {
          kind: Action;
          event: Event;
          store: Store;
          transactionId: string;
          userId: string;
          productId: string;
      };

export function classifyRevenueCatEvent(
    event: Event,
    allowedAppIds: ReadonlySet<string>,
): RevenueCatDecision {
    if (event.type === 'TEST') return { kind: 'ignored', reason: 'test_event' };
    if (!event.app_id || !allowedAppIds.has(event.app_id)) {
        return { kind: 'review', reason: 'unrecognized_app' };
    }
    if (event.environment !== 'SANDBOX') {
        return { kind: 'review', reason: 'unsupported_environment' };
    }

    let kind: Action;
    if (event.type === 'NON_RENEWING_PURCHASE') kind = 'purchase';
    else if (event.type === 'CANCELLATION' && event.cancel_reason === 'CUSTOMER_SUPPORT')
        kind = 'refund';
    else if (event.type === 'REFUND_REVERSED') kind = 'refund_reversed';
    else return { kind: 'review', reason: 'unsupported_event' };

    if (event.store !== 'APP_STORE' && event.store !== 'PLAY_STORE') {
        return { kind: 'review', reason: 'unsupported_store' };
    }
    if (!event.transaction_id || event.transaction_id.length > 200 || !event.product_id) {
        return { kind: 'review', reason: 'missing_transaction_identity' };
    }
    const userId = z.uuid().safeParse(event.app_user_id);
    if (!userId.success) return { kind: 'review', reason: 'unmapped_app_user' };
    const namedIdentities = [event.original_app_user_id, ...(event.aliases ?? [])].filter(
        (id): id is string => !!id && !id.startsWith('$RCAnonymousID:'),
    );
    if (namedIdentities.some((id) => id.toLowerCase() !== userId.data.toLowerCase())) {
        return { kind: 'review', reason: 'ambiguous_app_user' };
    }
    if (kind === 'purchase' && event.purchased_at_ms == null) {
        return { kind: 'review', reason: 'missing_purchase_time' };
    }
    if (
        event.event_timestamp_ms > Date.now() + 300_000 ||
        (kind === 'purchase' &&
            event.purchased_at_ms != null &&
            event.purchased_at_ms > event.event_timestamp_ms + 300_000)
    ) {
        return { kind: 'review', reason: 'invalid_event_time' };
    }
    return {
        kind,
        event,
        store: event.store,
        transactionId: event.transaction_id,
        userId: userId.data.toLowerCase(),
        productId: event.product_id,
    };
}
