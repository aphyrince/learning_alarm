import { HttpError } from '../../lib/http-error.js';
import type { CreditedPurchase, StoreRepository } from './store-repository.js';
import type {
    StoreEnvironment,
    StoreNotification,
    StorePlatform,
    StoreVerifier,
    VerifiedPurchase,
} from './store-types.js';

export type StoreMode = 'sandbox' | 'live';

export interface StorePurchaseInput {
    requestId: string;
    platform: StorePlatform;
    // Store product ID (Apple product ID or Google SKU), as listed by /v1/store-coin-products.
    productId: string;
    // Apple: StoreKit 2 signed transaction JWS. Google: purchaseToken.
    transaction: string;
}

export type StorePurchaseResult = CreditedPurchase & {
    replayed: boolean;
    // True when the server already consumed the Google purchase.
    finalized: boolean;
};

export interface StoreNotificationDecoders {
    apple?: { decodeNotification(signedPayload: string): StoreNotification };
    google?: { decodeNotification(body: unknown): StoreNotification };
}

export function expectedEnvironment(mode: StoreMode): StoreEnvironment {
    return mode === 'live' ? 'PRODUCTION' : 'SANDBOX';
}

export function createStorePurchaseService(options: {
    repository: Pick<StoreRepository, 'creditPurchase' | 'receiveNotification'>;
    verifiers: Partial<Record<StorePlatform, StoreVerifier>>;
    decoders?: StoreNotificationDecoders;
    mode: StoreMode;
}) {
    const expected = expectedEnvironment(options.mode);

    function check(verified: VerifiedPurchase, input: StorePurchaseInput, userId: string) {
        if (verified.environment !== expected) {
            throw new HttpError(
                409,
                'STORE_ENVIRONMENT_MISMATCH',
                'The purchase environment does not match the server mode.',
            );
        }
        if (verified.storeProductId !== input.productId || verified.quantity !== 1) {
            throw new HttpError(
                400,
                'INVALID_STORE_TRANSACTION',
                'Store transaction could not be verified.',
            );
        }
        if (verified.state === 'pending') {
            throw new HttpError(409, 'PURCHASE_PENDING', 'The purchase is awaiting approval.');
        }
        if (verified.state !== 'purchased') {
            throw new HttpError(409, 'PURCHASE_NOT_VALID', 'The purchase was canceled or refunded.');
        }
        // The app tags each purchase with the account; a transaction from another account is refused.
        if (verified.accountRef !== userId.toLowerCase()) {
            throw new HttpError(
                403,
                'STORE_ACCOUNT_MISMATCH',
                'The purchase belongs to a different account.',
            );
        }
    }

    async function process(notification: StoreNotification) {
        let resolved = notification;
        const actionable = notification.kind === 'refund' || notification.kind === 'refund_reversed';
        if (actionable && notification.environment === null) {
            resolved = { ...notification, environment: expected };
        }
        if (
            resolved.kind !== 'ignored' &&
            resolved.environment !== null &&
            resolved.environment !== expected
        ) {
            resolved = { ...resolved, kind: 'ignored', reason: 'environment_mismatch' };
        }
        await options.repository.receiveNotification(resolved);
    }

    return {
        async purchase(userId: string, input: StorePurchaseInput): Promise<StorePurchaseResult> {
            const verifier = options.verifiers[input.platform];
            if (!verifier) {
                throw new HttpError(400, 'STORE_NOT_ENABLED', 'This store is not enabled.');
            }
            const verified = await verifier.verify({
                productId: input.productId,
                transaction: input.transaction,
            });
            check(verified, input, userId);

            const result = await options.repository.creditPurchase(userId, verified);
            switch (result.status) {
                case 'conflict':
                    throw new HttpError(
                        409,
                        'STORE_TRANSACTION_CONFLICT',
                        'This store transaction was already used with different data.',
                    );
                case 'refunded':
                    throw new HttpError(409, 'PURCHASE_NOT_VALID', 'The purchase was canceled or refunded.');
                case 'unknown_product':
                    throw new HttpError(404, 'STORE_PRODUCT_UNKNOWN', 'Unknown store product.');
                case 'account_not_found':
                    throw new HttpError(404, 'COIN_ACCOUNT_NOT_FOUND', 'Coin account not found.');
                case 'balance_limit':
                    throw new HttpError(409, 'COIN_BALANCE_LIMIT', 'Coin balance limit reached.');
                default:
                    break;
            }

            let finalized = false;
            if (verifier.finalize) {
                try {
                    await verifier.finalize({
                        productId: input.productId,
                        transaction: input.transaction,
                    });
                    finalized = true;
                } catch {
                    // Coins are already credited; the app finishes the transaction as a fallback.
                }
            }
            const { status, ...credited } = result;
            return { ...credited, replayed: status === 'replayed', finalized };
        },

        async receiveApple(signedPayload: string): Promise<void> {
            if (!options.decoders?.apple) {
                throw new HttpError(404, 'NOT_FOUND', 'Resource not found.');
            }
            await process(options.decoders.apple.decodeNotification(signedPayload));
        },

        async receiveGoogle(body: unknown): Promise<void> {
            if (!options.decoders?.google) {
                throw new HttpError(404, 'NOT_FOUND', 'Resource not found.');
            }
            await process(options.decoders.google.decodeNotification(body));
        },
    };
}

export type StorePurchaseService = ReturnType<typeof createStorePurchaseService>;
