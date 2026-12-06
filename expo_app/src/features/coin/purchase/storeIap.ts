import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import type * as ExpoIap from 'expo-iap';
import {
    buildPurchaseRequest,
    PurchaseError,
    storeProductIdFor,
    toStoreTransaction,
    type StorePlatform,
    type StoreProduct,
    type StoreTransaction,
} from './purchaseLogic';

type Iap = typeof ExpoIap;
export type IapPurchase = ExpoIap.Purchase;

export interface PendingStorePurchase {
    purchase: IapPurchase;
    transaction: StoreTransaction;
}

function currentPlatform(): StorePlatform {
    if (Platform.OS === 'ios' || Platform.OS === 'android') return Platform.OS;
    throw new PurchaseError('unavailable', '이 기기에서는 스토어 결제를 사용할 수 없습니다.');
}

// 네이티브 모듈이 없는 환경(Expo Go, 웹, 모듈이 빠진 빌드)에서도 앱이 죽지 않도록 사용할 때 불러온다.
function loadIap(): Iap {
    currentPlatform();
    if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
        throw new PurchaseError(
            'unavailable',
            'Expo Go에서는 결제를 사용할 수 없습니다. 개발 빌드가 필요합니다.',
        );
    }
    try {
        return require('expo-iap') as Iap;
    } catch {
        throw new PurchaseError('unavailable', '이 빌드에는 결제 모듈이 포함되어 있지 않습니다.');
    }
}

let connection: Promise<unknown> | null = null;

async function connect(iap: Iap): Promise<void> {
    connection ??= iap.initConnection().catch((error: unknown) => {
        connection = null;
        throw error;
    });
    await connection;
}

// 스토어가 알려주는 현지 가격 문자열. 실패하면 빈 값을 돌려 가격 없이 표시한다.
export async function loadStorePrices(products: StoreProduct[]): Promise<Record<string, string>> {
    const ids = products
        .map((product) => storeProductIdFor(product, Platform.OS))
        .filter((id): id is string => !!id);
    if (ids.length === 0) return {};
    try {
        const iap = loadIap();
        await connect(iap);
        const found = (await iap.fetchProducts({ skus: ids, type: 'in-app' })) ?? [];
        return Object.fromEntries(found.map((item) => [item.id, item.displayPrice]));
    } catch (error) {
        console.warn('스토어 가격을 불러오지 못했습니다.', error);
        return {};
    }
}

// 결제창을 열고 스토어가 거래를 확정하면 서버 검증에 필요한 값을 돌려준다.
// 거래는 아직 완료(finish) 처리하지 않는다. 서버가 코인을 지급한 뒤에만 finishPurchase를 호출한다.
export async function purchaseProduct(
    product: StoreProduct,
    userId: string,
): Promise<PendingStorePurchase> {
    const platform = currentPlatform();
    const storeProductId = storeProductIdFor(product, platform);
    if (!storeProductId) {
        throw new PurchaseError('unavailable', '이 기기에서 구매할 수 없는 상품입니다.');
    }
    const iap = loadIap();
    await connect(iap);

    return new Promise<PendingStorePurchase>((resolve, reject) => {
        let settled = false;
        const subscriptions: { remove: () => void }[] = [];
        const settle = (action: () => void) => {
            if (settled) return;
            settled = true;
            subscriptions.forEach((subscription) => subscription.remove());
            action();
        };
        const accept = (purchase: IapPurchase) => {
            if (purchase.productId !== storeProductId) return;
            const transaction = toStoreTransaction(purchase);
            if (transaction) settle(() => resolve({ purchase, transaction }));
            else {
                settle(() =>
                    reject(
                        new PurchaseError(
                            'pending',
                            '결제가 승인 대기 중입니다. 승인되면 앱을 다시 열어 결제를 반영해 주세요.',
                        ),
                    ),
                );
            }
        };
        subscriptions.push(iap.purchaseUpdatedListener(accept));
        subscriptions.push(iap.purchaseErrorListener((error) => settle(() => reject(error))));
        iap.requestPurchase({
            type: 'in-app',
            request: buildPurchaseRequest(platform, storeProductId, userId),
        }).catch((error: unknown) => settle(() => reject(error)));
    });
}

// 서버가 코인을 지급한 뒤 거래를 소비/완료한다. Android는 서버가 이미 소비했을 수 있어 오류를 무시한다.
export async function finishPurchase(purchase: IapPurchase): Promise<void> {
    try {
        await loadIap().finishTransaction({ purchase, isConsumable: true });
    } catch (error) {
        console.warn('스토어 거래 완료 처리에 실패했습니다.', error);
    }
}

// 앱이 결제 직후 종료되는 등 완료되지 않은 거래를 찾는다. 서버 호출은 멱등이라 다시 보내도 안전하다.
export async function findUnfinishedPurchases(
    products: StoreProduct[],
): Promise<PendingStorePurchase[]> {
    const known = new Set(
        products
            .map((product) => storeProductIdFor(product, Platform.OS))
            .filter((id): id is string => !!id),
    );
    const iap = loadIap();
    await connect(iap);
    const candidates: IapPurchase[] = [...(await iap.getAvailablePurchases())];
    if (Platform.OS === 'ios') {
        const pendingIos = (
            iap as unknown as { getPendingTransactionsIOS?: () => Promise<IapPurchase[]> }
        ).getPendingTransactionsIOS;
        if (pendingIos) candidates.push(...(await pendingIos().catch(() => [])));
    }
    const seen = new Set<string>();
    const result: PendingStorePurchase[] = [];
    for (const purchase of candidates) {
        const transaction = toStoreTransaction(purchase);
        if (!transaction || !known.has(transaction.productId) || seen.has(transaction.token)) continue;
        seen.add(transaction.token);
        result.push({ purchase, transaction });
    }
    return result;
}
