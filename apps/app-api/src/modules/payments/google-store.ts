import { createSign } from 'node:crypto';
import { z } from 'zod';
import { HttpError } from '../../lib/http-error.js';
import type { StoreNotification, StoreVerifier, VerifiedPurchase } from './store-types.js';

const serviceAccountSchema = z.object({
    client_email: z.string().min(3),
    private_key: z.string().min(20),
});
export type GoogleServiceAccount = z.infer<typeof serviceAccountSchema>;

export function parseServiceAccount(json: string): GoogleServiceAccount {
    return serviceAccountSchema.parse(JSON.parse(json));
}

const productPurchaseSchema = z.object({
    purchaseTimeMillis: z.string().regex(/^\d+$/),
    purchaseState: z.number().int(),
    consumptionState: z.number().int().optional(),
    orderId: z.string().min(1).max(200).optional(),
    // 0 = license-tester purchase; 1 = promo code; 2 = rewarded ad. Absent for real purchases.
    purchaseType: z.number().int().optional(),
    quantity: z.number().int().min(1).max(100).optional(),
    obfuscatedExternalAccountId: z.string().max(255).optional(),
});

const rtdnSchema = z.object({
    message: z.object({
        data: z.string().min(1).max(65536),
        messageId: z.string().min(1).max(200),
    }),
});

const rtdnDataSchema = z.object({
    packageName: z.string().optional(),
    eventTimeMillis: z.string().regex(/^\d+$/).optional(),
    testNotification: z.unknown().optional(),
    voidedPurchaseNotification: z
        .object({
            purchaseToken: z.string().optional(),
            orderId: z.string().min(1).max(200),
            // 1 = subscription, 2 = one-time product
            productType: z.number().int(),
            // 1 = full refund, 2 = quantity-based partial refund
            refundType: z.number().int().optional(),
        })
        .optional(),
});

const baseUrl = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications';
const scope = 'https://www.googleapis.com/auth/androidpublisher';
const tokenUrl = 'https://oauth2.googleapis.com/token';

function invalid(): never {
    throw new HttpError(400, 'INVALID_STORE_TRANSACTION', 'Store transaction could not be verified.');
}

function unavailable(): never {
    throw new HttpError(503, 'STORE_PROVIDER_UNAVAILABLE', 'The store is unavailable.');
}

function base64url(value: string | Buffer): string {
    return Buffer.from(value).toString('base64url');
}

export interface GoogleStoreOptions {
    packageName: string;
    serviceAccount: GoogleServiceAccount;
    fetch?: typeof fetch;
    now?: () => Date;
    timeoutMs?: number;
}

export function createGoogleStore(options: GoogleStoreOptions) {
    const fetcher = options.fetch ?? fetch;
    const now = options.now ?? (() => new Date());
    const timeoutMs = options.timeoutMs ?? 8000;
    let cached: { value: string; expiresAt: number } | undefined;

    async function accessToken(): Promise<string> {
        if (cached && cached.expiresAt > now().getTime() + 60_000) return cached.value;
        const issuedAt = Math.floor(now().getTime() / 1000);
        const unsigned = `${base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${base64url(
            JSON.stringify({
                iss: options.serviceAccount.client_email,
                scope,
                aud: tokenUrl,
                iat: issuedAt,
                exp: issuedAt + 3600,
            }),
        )}`;
        let assertion: string;
        try {
            const signature = createSign('RSA-SHA256')
                .update(unsigned)
                .sign(options.serviceAccount.private_key);
            assertion = `${unsigned}.${base64url(signature)}`;
        } catch {
            return unavailable();
        }
        let response: Response;
        try {
            response = await fetcher(tokenUrl, {
                method: 'POST',
                headers: { 'content-type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({
                    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
                    assertion,
                }),
                signal: AbortSignal.timeout(timeoutMs),
            });
        } catch {
            return unavailable();
        }
        const body = z
            .object({ access_token: z.string().min(1), expires_in: z.number().positive() })
            .safeParse(response.ok ? await response.json().catch(() => null) : null);
        if (!body.success) return unavailable();
        cached = {
            value: body.data.access_token,
            expiresAt: now().getTime() + body.data.expires_in * 1000,
        };
        return cached.value;
    }

    function productUrl(productId: string, token: string, action?: string): string {
        const path = `${baseUrl}/${encodeURIComponent(options.packageName)}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}`;
        return action ? `${path}:${action}` : path;
    }

    async function call(url: string, method: 'GET' | 'POST'): Promise<Response> {
        let response: Response;
        try {
            response = await fetcher(url, {
                method,
                headers: { authorization: `Bearer ${await accessToken()}` },
                signal: AbortSignal.timeout(timeoutMs),
            });
        } catch (error) {
            if (error instanceof HttpError) throw error;
            return unavailable();
        }
        return response;
    }

    const verifier: StoreVerifier = {
        store: 'PLAY_STORE',
        async verify({ productId, transaction }): Promise<VerifiedPurchase> {
            const response = await call(productUrl(productId, transaction), 'GET');
            if ([400, 404, 410].includes(response.status)) return invalid();
            if (!response.ok) return unavailable();
            const parsed = productPurchaseSchema.safeParse(await response.json().catch(() => null));
            if (!parsed.success || !parsed.data.orderId) return invalid();
            const data = parsed.data;
            if (data.purchaseType !== undefined && data.purchaseType !== 0) return invalid();
            return {
                store: 'PLAY_STORE',
                environment: data.purchaseType === 0 ? 'SANDBOX' : 'PRODUCTION',
                transactionId: data.orderId as string,
                storeProductId: productId,
                purchasedAt: new Date(Number(data.purchaseTimeMillis)),
                quantity: data.quantity ?? 1,
                state:
                    data.purchaseState === 0
                        ? 'purchased'
                        : data.purchaseState === 2
                          ? 'pending'
                          : 'canceled',
                accountRef: data.obfuscatedExternalAccountId?.toLowerCase() ?? null,
                priceMinor: null,
                currency: null,
            };
        },
        // Consuming also acknowledges the purchase, so Google will not refund it after three days.
        async finalize({ productId, transaction }) {
            const response = await call(productUrl(productId, transaction, 'consume'), 'POST');
            // 400 means it was already consumed.
            if (!response.ok && response.status !== 400) unavailable();
        },
    };

    // Pub/Sub push body of a Real-time Developer Notification.
    function decodeNotification(body: unknown): StoreNotification {
        const push = rtdnSchema.safeParse(body);
        if (!push.success) return invalid();
        let data: z.infer<typeof rtdnDataSchema>;
        try {
            const decoded: unknown = JSON.parse(
                Buffer.from(push.data.message.data, 'base64').toString('utf8'),
            );
            const parsed = rtdnDataSchema.safeParse(decoded);
            if (!parsed.success) return invalid();
            data = parsed.data;
        } catch {
            return invalid();
        }
        const base = {
            id: `google:${push.data.message.messageId}`,
            store: 'PLAY_STORE' as const,
            environment: null,
            eventAt: new Date(data.eventTimeMillis ? Number(data.eventTimeMillis) : now().getTime()),
            storeProductId: null,
        };
        const ignored = (type: string, reason: string): StoreNotification => ({
            ...base,
            type,
            kind: 'ignored',
            transactionId: null,
            reason,
        });
        if (data.packageName !== options.packageName) return ignored('UNKNOWN', 'package_mismatch');
        if (data.testNotification !== undefined) return ignored('TEST', 'test_notification');
        const voided = data.voidedPurchaseNotification;
        if (!voided) return ignored('OTHER', 'unsupported_type');
        if (voided.productType !== 2) return ignored('VOIDED_PURCHASE', 'not_one_time_product');
        return {
            ...base,
            type: 'VOIDED_PURCHASE',
            kind: voided.refundType === 2 ? 'review' : 'refund',
            transactionId: voided.orderId,
            ...(voided.refundType === 2 ? { reason: 'partial_refund' } : {}),
        };
    }

    return { verifier, decodeNotification };
}

export type GoogleStore = ReturnType<typeof createGoogleStore>;
