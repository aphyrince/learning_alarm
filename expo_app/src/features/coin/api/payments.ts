import { randomUUID } from 'expo-crypto';
import { authorizedRequest } from '@/lib/api/authorizedRequest';
import { parsePayments, parsePurchaseResult } from './schemas';

// 상품 결제 후 코인 충전. 같은 requestId로 다시 보내도 서버가 한 번만 처리한다.
export async function getPurchase(productId: string, requestId: string = randomUUID()) {
    const response = await authorizedRequest('/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId, productId }),
    });

    return parsePurchaseResult(await response.json());
}

export async function getPaymentList() {
    const response = await authorizedRequest(
        (session) => `/payments?userId=${encodeURIComponent(session.userId)}`,
    );

    return parsePayments(await response.json());
}
