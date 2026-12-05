import { classifyRevenueCatEvent } from './classify.js';
import type { RevenueCatWebhook } from './webhook.js';

export function createRevenueCatService(
    repository: {
        receive(
            event: RevenueCatWebhook,
            decision: ReturnType<typeof classifyRevenueCatEvent>,
        ): Promise<void>;
    },
    allowedAppIds: ReadonlySet<string>,
) {
    return {
        receive(event: RevenueCatWebhook): Promise<void> {
            return repository.receive(event, classifyRevenueCatEvent(event.event, allowedAppIds));
        },
    };
}
