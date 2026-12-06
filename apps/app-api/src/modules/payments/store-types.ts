export type StoreName = 'APP_STORE' | 'PLAY_STORE';
export type StoreEnvironment = 'SANDBOX' | 'PRODUCTION';
export type StorePlatform = 'ios' | 'android';
export type StorePurchaseState = 'purchased' | 'pending' | 'canceled' | 'revoked';

export interface VerifiedPurchase {
    store: StoreName;
    environment: StoreEnvironment;
    // Apple transactionId or Google orderId; unique per purchase.
    transactionId: string;
    storeProductId: string;
    purchasedAt: Date;
    quantity: number;
    state: StorePurchaseState;
    // Apple appAccountToken / Google obfuscatedExternalAccountId set by the app at purchase time.
    accountRef: string | null;
    priceMinor: number | null;
    currency: string | null;
}

export interface StoreVerifier {
    readonly store: StoreName;
    // Throws HttpError for invalid, forged or unreachable-store cases.
    verify(input: { productId: string; transaction: string }): Promise<VerifiedPurchase>;
    // Google only: consume the purchase after coins were credited so it can be bought again.
    finalize?(input: { productId: string; transaction: string }): Promise<void>;
}

export interface StoreNotification {
    id: string;
    type: string;
    kind: 'refund' | 'refund_reversed' | 'review' | 'ignored';
    store: StoreName;
    environment: StoreEnvironment | null;
    transactionId: string | null;
    storeProductId: string | null;
    eventAt: Date;
    reason?: string;
}
