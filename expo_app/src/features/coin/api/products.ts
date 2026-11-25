import { authorizedRequest } from '@/lib/api/authorizedRequest';
import { parseCoinProducts } from './schemas';

// 충전 상품 목록 조회
export async function getProducts() {
    const response = await authorizedRequest('/coin-products');

    return parseCoinProducts(await response.json());
}
