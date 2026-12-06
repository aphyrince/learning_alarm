import { z } from 'zod';
import { authorizedRequest } from '@/lib/api/authorizedRequest';
import { parseWith } from '@/lib/api/schema';
import type { StoreProduct } from './purchaseLogic';

const storeProductSchema = z.object({
    productId: z.string().min(1),
    name: z.string(),
    description: z.string(),
    coins: z.number().int().positive(),
    appleProductId: z.string().nullable(),
    googleProductId: z.string().nullable(),
    displayOrder: z.number().int(),
});

const parseStoreProducts = parseWith<StoreProduct[]>(
    z.array(storeProductSchema),
    '유효하지 않은 스토어 상품 목록 응답입니다.',
);

// 서버가 스토어 결제 모드일 때만 열리는 상품 목록. 가격은 스토어에서 가져온다.
export async function getStoreProducts(): Promise<StoreProduct[]> {
    const response = await authorizedRequest('/v1/store-coin-products');
    return parseStoreProducts(await response.json());
}
