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

const pendingMessage = '결제가 승인 대기 중입니다. 승인되면 앱을 다시 열어 결제를 반영해 주세요.';

const serverMessages: Record<string, string> = {
    PURCHASE_PENDING: pendingMessage,
    PURCHASE_NOT_VALID: '취소되었거나 환불된 결제입니다.',
    STORE_TRANSACTION_CONFLICT: '이미 다른 계정에서 처리된 결제입니다.',
    STORE_ENVIRONMENT_MISMATCH: '결제 환경이 서버 설정과 일치하지 않습니다.',
    STORE_ACCOUNT_MISMATCH: '다른 계정으로 진행된 결제입니다.',
    COIN_BALANCE_LIMIT: '코인 보유 한도를 넘어 충전할 수 없습니다. 결제는 반영되지 않았습니다.',
    STORE_PRODUCT_UNKNOWN: '서버에 등록되지 않은 상품입니다.',
    STORE_NOT_ENABLED: '이 스토어 결제는 아직 사용할 수 없습니다.',
    INVALID_STORE_TRANSACTION: '결제 내역을 확인하지 못했습니다.',
    STORE_PROVIDER_UNAVAILABLE: '스토어 확인이 지연되고 있습니다. 잠시 후 앱을 다시 열어 주세요.',
};

// 사용자 취소는 메시지가 없다(null). expo-iap 오류 코드와 서버 오류 코드를 모두 처리한다.
export function purchaseErrorMessage(error: unknown): string | null {
    if (error instanceof PurchaseError) {
        return error.kind === 'cancelled' ? null : error.message;
    }
    const { status, code, userCancelled } = (error ?? {}) as ErrorLike;
    if (userCancelled === true || code === 'user-cancelled') return null;
    if (typeof code === 'string' && typeof status === 'number' && serverMessages[code]) {
        return serverMessages[code];
    }
    if (code === 'deferred-payment' || code === 'pending') return pendingMessage;
    if (code === 'already-owned') return '이미 구매한 상품입니다. 앱을 다시 열어 결제를 반영해 주세요.';
    if (code === 'network-error') return '네트워크 오류로 결제하지 못했습니다. 연결을 확인해 주세요.';
    if (code === 'item-unavailable' || code === 'sku-not-found') return '현재 구매할 수 없는 상품입니다.';
    if (status === 429) return '요청이 많습니다. 잠시 후 다시 시도해 주세요.';
    return '결제에 실패했습니다. 잠시 후 다시 시도해 주세요.';
}

// 코인을 줄 필요가 없는 결제(취소·환불)는 스토어 대기열에서 치워도 안전하다.
export function canFinishWithoutCredit(error: unknown): boolean {
    const { status, code } = (error ?? {}) as ErrorLike;
    return status === 409 && code === 'PURCHASE_NOT_VALID';
}
