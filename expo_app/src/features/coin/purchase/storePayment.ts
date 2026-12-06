import { z } from 'zod';
import { authorizedRequest } from '@/lib/api/authorizedRequest';
import { parseWith } from '@/lib/api/schema';
import { stableRequestId, type StorePlatform, type StoreTransaction } from './purchaseLogic';

const storeCreditSchema = z.object({
    balance: z.number().int().min(0),
    replayed: z.boolean(),
    finalized: z.boolean(),
});

export type StoreCredit = z.infer<typeof storeCreditSchema>;

const parseStoreCredit = parseWith(storeCreditSchema, '유효하지 않은 결제 응답입니다.');

// 서버가 스토어에 직접 확인한 뒤 코인을 한 번만 지급한다. 같은 거래를 다시 보내도 안전하다.
export async function submitStoreTransaction(
    platform: StorePlatform,
    transaction: StoreTransaction,
): Promise<StoreCredit> {
    const response = await authorizedRequest('/v1/payments/store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            requestId: stableRequestId(`${platform}:${transaction.token}`),
            platform,
            productId: transaction.productId,
            transaction: transaction.token,
        }),
    });
    return parseStoreCredit(await response.json());
}
