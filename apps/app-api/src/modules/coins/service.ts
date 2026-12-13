import { HttpError } from '../../lib/http-error.js';
import type { CoinRepository } from './repository.js';
import type { SpendCoinsInput } from './schemas.js';

const products = [
    { productId: 'coin_50', coins: 50, price: 600 },
    { productId: 'coin_100', coins: 100, price: 1100 },
] as const;

export function createCoinService(
    repository: CoinRepository,
    alarmPenaltyCoins: number,
    mockPurchases = false,
    mockPurchaseUserIds?: ReadonlySet<string>,
) {
    function canMockPurchase(userId: string): boolean {
        return (
            mockPurchases &&
            (!mockPurchaseUserIds || mockPurchaseUserIds.has(userId.toLowerCase()))
        );
    }

    return {
        async getAccount(userId: string) {
            const account = await repository.getAccount(userId);
            if (!account)
                throw new HttpError(404, 'COIN_ACCOUNT_NOT_FOUND', 'Coin account not found.');
            return account;
        },

        listTransactions(userId: string, limit: number, skip: number) {
            return repository.listTransactions(userId, limit, skip);
        },

        listPayments(userId: string, limit: number, skip: number) {
            return repository.listPayments(userId, limit, skip);
        },

        getProducts(userId?: string) {
            const userCanMock =
                mockPurchases &&
                (!mockPurchaseUserIds ||
                    (userId !== undefined && mockPurchaseUserIds.has(userId.toLowerCase())));
            return products.map((product) => ({
                ...product,
                purchaseMode: userCanMock ? ('mock' as const) : ('disabled' as const),
            }));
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
                throw new HttpError(
                    409,
                    'IDEMPOTENCY_CONFLICT',
                    'Request ID was already used with different data.',
                );
            }
            return result;
        },

        async createPayment(
            userId: string,
            input: { requestId: string; productId: 'coin_50' | 'coin_100' },
        ) {
            if (!mockPurchases) {
                throw new HttpError(
                    503,
                    'PAYMENT_PROVIDER_UNAVAILABLE',
                    'Payments are unavailable until a payment provider is configured.',
                );
            }
            if (!canMockPurchase(userId)) {
                throw new HttpError(
                    403,
                    'MOCK_PURCHASE_NOT_ALLOWED',
                    'This account is not allowed to use mock purchases.',
                );
            }
            const product = products.find((item) => item.productId === input.productId);
            if (!product) throw new HttpError(400, 'INVALID_PRODUCT', 'Unknown product.');
            const result = await repository.mockPurchase(userId, {
                requestId: input.requestId.toLowerCase(),
                productId: product.productId,
                coins: product.coins,
            });
            if (result.status === 'account_not_found')
                throw new HttpError(404, 'COIN_ACCOUNT_NOT_FOUND', 'Coin account not found.');
            if (result.status === 'idempotency_conflict')
                throw new HttpError(
                    409,
                    'IDEMPOTENCY_CONFLICT',
                    'Request ID was already used with different data.',
                );
            if (result.status === 'balance_limit')
                throw new HttpError(409, 'COIN_BALANCE_LIMIT', 'Coin balance limit reached.');
            return result;
        },
    };
}

export type CoinService = ReturnType<typeof createCoinService>;
