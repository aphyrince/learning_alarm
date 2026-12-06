import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';
import { verifyAppleSignedData } from './apple-jws.js';
import type {
    StoreEnvironment,
    StoreNotification,
    StoreVerifier,
    VerifiedPurchase,
} from './store-types.js';

const transactionSchema = z.object({
    transactionId: z.string().min(1).max(200),
    bundleId: z.string().min(1),
    productId: z.string().min(1).max(255),
    purchaseDate: z.number().int().nonnegative(),
    quantity: z.number().int().min(1).max(100).optional(),
    type: z.string().optional(),
    appAccountToken: z.string().max(255).optional(),
    environment: z.string(),
    revocationDate: z.number().int().optional(),
    price: z.number().finite().nonnegative().optional(),
    currency: z
        .string()
        .regex(/^[A-Z]{3}$/)
        .optional(),
});

const notificationSchema = z.object({
    notificationType: z.string().min(1).max(100),
    subtype: z.string().max(100).optional(),
    notificationUUID: z.string().min(1).max(200),
    signedDate: z.number().int().nonnegative(),
    data: z
        .object({
            environment: z.string().optional(),
            bundleId: z.string().optional(),
            appAppleId: z.union([z.number(), z.string()]).optional(),
            signedTransactionInfo: z.string().optional(),
        })
        .optional(),
});

function invalid(): never {
    throw new HttpError(400, 'INVALID_STORE_TRANSACTION', 'Store transaction could not be verified.');
}

// Xcode and local StoreKit testing environments are never accepted as paid purchases.
function toEnvironment(value: string | undefined): StoreEnvironment | null {
    if (value === 'Sandbox') return 'SANDBOX';
    if (value === 'Production') return 'PRODUCTION';
    return null;
}

// StoreKit reports prices in thousandths of the currency unit.
function minorUnits(milli: number | undefined, currency: string | undefined): number | null {
    if (milli === undefined || !currency) return null;
    let digits: number | undefined;
    try {
        digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
            .maximumFractionDigits;
    } catch {
        return null;
    }
    if (digits === undefined) return null;
    const value = Math.round((milli * 10 ** digits) / 1000);
    return Number.isSafeInteger(value) && value <= 2_147_483_647 ? value : null;
}

export interface AppleStoreOptions {
    bundleId: string;
    appAppleId?: string | undefined;
    roots?: readonly Buffer[];
    now?: () => Date;
}

export function createAppleStore(options: AppleStoreOptions) {
    const verifyJws = (jws: string) =>
        verifyAppleSignedData(jws, {
            ...(options.roots === undefined ? {} : { roots: options.roots }),
            ...(options.now === undefined ? {} : { now: options.now }),
        });

    function readTransaction(jws: string) {
        const parsed = transactionSchema.safeParse(verifyJws(jws));
        if (!parsed.success || parsed.data.bundleId !== options.bundleId) return invalid();
        return parsed.data;
    }

    const verifier: StoreVerifier = {
        store: 'APP_STORE',
        async verify({ productId, transaction }): Promise<VerifiedPurchase> {
            const data = readTransaction(transaction);
            const environment = toEnvironment(data.environment);
            if (
                !environment ||
                data.productId !== productId ||
                (data.type !== undefined && data.type !== 'Consumable')
            ) {
                return invalid();
            }
            return {
                store: 'APP_STORE',
                environment,
                transactionId: data.transactionId,
                storeProductId: data.productId,
                purchasedAt: new Date(data.purchaseDate),
                quantity: data.quantity ?? 1,
                state: data.revocationDate === undefined ? 'purchased' : 'revoked',
                accountRef: data.appAccountToken?.toLowerCase() ?? null,
                priceMinor: minorUnits(data.price, data.currency),
                currency: data.currency ?? null,
            };
        },
    };

    // App Store Server Notifications V2: only refunds, revocations and refund reversals matter.
    function decodeNotification(signedPayload: string): StoreNotification {
        const parsed = notificationSchema.safeParse(verifyJws(signedPayload));
        if (!parsed.success) return invalid();
        const notification = parsed.data;
        const base = {
            id: notification.notificationUUID,
            type: notification.notificationType,
            store: 'APP_STORE' as const,
            eventAt: new Date(notification.signedDate),
        };
        const data = notification.data;
        const environment = toEnvironment(data?.environment);
        const ignored = (reason: string): StoreNotification => ({
            ...base,
            kind: 'ignored',
            environment,
            transactionId: null,
            storeProductId: null,
            reason,
        });
        if (!data || (data.bundleId !== undefined && data.bundleId !== options.bundleId)) {
            return ignored(data ? 'bundle_mismatch' : 'no_data');
        }
        if (
            options.appAppleId !== undefined &&
            data.appAppleId !== undefined &&
            String(data.appAppleId) !== options.appAppleId
        ) {
            return ignored('app_mismatch');
        }
        const type = notification.notificationType;
        const kind =
            type === 'REFUND' || type === 'REVOKE'
                ? 'refund'
                : type === 'REFUND_REVERSED'
                  ? 'refund_reversed'
                  : null;
        if (!kind || !data.signedTransactionInfo) return ignored('unsupported_type');
        const transaction = readTransaction(data.signedTransactionInfo);
        return {
            ...base,
            kind,
            environment: toEnvironment(transaction.environment),
            transactionId: transaction.transactionId,
            storeProductId: transaction.productId,
        };
    }

    return { verifier, decodeNotification };
}

export type AppleStore = ReturnType<typeof createAppleStore>;
