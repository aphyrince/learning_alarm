import { HttpError } from '../../lib/http-error.js';
import type { CoinRepository } from './repository.js';
import type { SpendCoinsInput } from './schemas.js';

const products = [
    { productId: 'coin_50', coins: 50, price: 600 },
    { productId: 'coin_100', coins: 100, price: 1100 },
] as const;

export function createCoinService(repository: CoinRepository, alarmPenaltyCoins: number) {
    return {
        async getAccount(userId: string) {
            const account = await repository.getAccount(userId);
            if (!account) throw new HttpError(404, 'COIN_ACCOUNT_NOT_FOUND', 'Coin account not found.');
            return account;
        },

        listTransactions(userId: string, limit: number, skip: number) {
            return repository.listTransactions(userId, limit, skip);
        },

        listPayments(userId: string, limit: number, skip: number) {
            return repository.listPayments(userId, limit, skip);
        },

        getProducts() {
            return products;
        },

        async spend(userId: string, input: SpendCoinsInput) {
            if (input.amount !== alarmPenaltyCoins) {
                throw new HttpError(400, 'INVALID_SPEND', 'Requested spend amount is not allowed.');
            }
            const result = await repository.spend(userId, {
                requestId: input.requestId.toLowerCase(),
                amount: input.amount,
                description: input.description,
            });
            if (result.status === 'account_not_found') {
                throw new HttpError(404, 'COIN_ACCOUNT_NOT_FOUND', 'Coin account not found.');
            }
            if (result.status === 'insufficient_balance') {
                throw new HttpError(409, 'INSUFFICIENT_BALANCE', 'Insufficient coin balance.');
            }
            if (result.status === 'idempotency_conflict') {
                throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Request ID was already used with different data.');
            }
            return result;
        },

        async createPayment(_input: { requestId: string; productId: 'coin_50' | 'coin_100' }): Promise<never> {
            throw new HttpError(
                503,
                'PAYMENT_PROVIDER_UNAVAILABLE',
                'Payments are unavailable until a payment provider is configured.',
            );
        },
    };
}

export type CoinService = ReturnType<typeof createCoinService>;
