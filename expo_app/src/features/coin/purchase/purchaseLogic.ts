import { t, type TranslationKey } from '@/lib/i18n';

export type PurchaseMode = 'disabled' | 'mock' | 'sandbox' | 'live';
export type StorePlatform = 'ios' | 'android';

export interface StoreProduct {
    productId: string;
    name: string;
    description: string;
    coins: number;
    appleProductId: string | null;
    googleProductId: string | null;
    displayOrder: number;
}

// 스토어에서 받은 결제 중 서버 검증에 필요한 값. iOS는 StoreKit 2 서명 JWS, Android는 purchaseToken.
export interface StoreTransaction {
    productId: string;
    token: string;
}

// 앱이 실제 스토어 결제를 쓸지 여부. mock/disabled는 기존 테스트 충전 화면을 그대로 쓴다.
export function usesStorePurchase(mode: PurchaseMode): boolean {
    return mode === 'sandbox' || mode === 'live';
}

export function storeProductIdFor(product: StoreProduct, platform: string): string | null {
    if (platform === 'ios') return product.appleProductId;
    if (platform === 'android') return product.googleProductId;
    return null;
}

export class PurchaseError extends Error {
    constructor(
        readonly kind: 'cancelled' | 'pending' | 'unavailable' | 'failed',
        message: string,
    ) {
        super(message);
        this.name = 'PurchaseError';
    }
}

// 서버가 사용자 ID로 결제 계정을 대조하므로 iOS appAccountToken(UUID)과
// Android obfuscatedAccountId에 서버 사용자 ID를 그대로 넣는다.
export function buildPurchaseRequest(platform: StorePlatform, storeProductId: string, userId: string) {
    return platform === 'ios'
        ? { apple: { sku: storeProductId, appAccountToken: userId, quantity: 1 } }
        : { google: { skus: [storeProductId], obfuscatedAccountId: userId } };
}

interface PurchaseLike {
    productId?: string | null;
    purchaseToken?: string | null;
    purchaseState?: string | null;
}

// 스토어가 아직 승인하지 않았거나(pending) 토큰이 없는 결제는 서버로 보내지 않는다.
export function toStoreTransaction(purchase: PurchaseLike): StoreTransaction | null {
    if (!purchase.productId || !purchase.purchaseToken) return null;
    if (purchase.purchaseState === 'pending') return null;
    return { productId: purchase.productId, token: purchase.purchaseToken };
}

// 같은 스토어 거래는 항상 같은 requestId를 쓰도록 거래 토큰에서 UUID 형식 값을 만든다.
export function stableRequestId(seed: string): string {
    const words = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b];
    for (let round = 0; round < 4; round += 1) {
        let hash = words[round]!;
        for (let index = 0; index < seed.length; index += 1) {
            hash = Math.imul(hash ^ seed.charCodeAt(index), 0x01000193) >>> 0;
            hash = (hash ^ (hash >>> 15) ^ round) >>> 0;
        }
        words[round] = hash;
    }
    const hex = words.map((word) => word.toString(16).padStart(8, '0')).join('');
    const variant = ((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

interface ErrorLike {
    status?: unknown;
    code?: unknown;
    userCancelled?: unknown;
}

const serverMessages: Record<string, TranslationKey> = {
    PURCHASE_PENDING: 'purchase.pending',
    PURCHASE_NOT_VALID: 'purchase.notValid',
    STORE_TRANSACTION_CONFLICT: 'purchase.conflict',
    STORE_ENVIRONMENT_MISMATCH: 'purchase.environmentMismatch',
    STORE_ACCOUNT_MISMATCH: 'purchase.accountMismatch',
    COIN_BALANCE_LIMIT: 'purchase.balanceLimit',
    STORE_PRODUCT_UNKNOWN: 'purchase.unknownProduct',
    STORE_NOT_ENABLED: 'purchase.storeDisabled',
    INVALID_STORE_TRANSACTION: 'purchase.invalidTransaction',
    STORE_PROVIDER_UNAVAILABLE: 'purchase.providerUnavailable',
};

// 사용자 취소는 메시지가 없다(null). expo-iap 오류 코드와 서버 오류 코드를 모두 처리한다.
export function purchaseErrorMessage(error: unknown): string | null {
    if (error instanceof PurchaseError) {
        return error.kind === 'cancelled' ? null : error.message;
    }
    const { status, code, userCancelled } = (error ?? {}) as ErrorLike;
    if (userCancelled === true || code === 'user-cancelled') return null;
    if (typeof code === 'string' && typeof status === 'number' && serverMessages[code]) {
        return t(serverMessages[code]);
    }
    if (code === 'deferred-payment' || code === 'pending') return t('purchase.pending');
    if (code === 'already-owned') return t('purchase.alreadyOwned');
    if (code === 'network-error') return t('purchase.network');
    if (code === 'item-unavailable' || code === 'sku-not-found') return t('purchase.itemUnavailable');
    if (status === 429) return t('common.tooManyRequests');
    return t('purchase.failed');
}

// 코인을 줄 필요가 없는 결제(취소·환불)는 스토어 대기열에서 치워도 안전하다.
export function canFinishWithoutCredit(error: unknown): boolean {
    const { status, code } = (error ?? {}) as ErrorLike;
    return status === 409 && code === 'PURCHASE_NOT_VALID';
}
