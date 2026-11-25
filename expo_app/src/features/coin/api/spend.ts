import { authorizedRequest } from '@/lib/api/authorizedRequest';
import { parseSpendResult } from './schemas';

export interface SpendInput {
    amount: number;
    description: string;
    // 실패 후 재시도할 때 같은 값을 넘기면 중복 차감되지 않는다.
    requestId: string;
}

// 코인을 사용(차감)한다. 잔액이 부족하면 서버가 409를 반환한다.
export async function spendCoins(input: SpendInput) {
    const response = await authorizedRequest('/coin-transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
    });

    return parseSpendResult(await response.json());
}
