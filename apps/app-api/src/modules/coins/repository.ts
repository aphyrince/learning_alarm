import { and, desc, eq } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import { coinAccounts, coinTransactions, payments } from '../../db/schema/coins.js';
import type { CoinTransactionResponse, SpendCoinsInput } from './schemas.js';

interface SpendEntry {
    amount: number;
    description: string;
    requestId: string;
}

function toTransaction(row: {
    id: string;
    userId: string;
    amount: number;
    type: 'charge' | 'spend' | 'reward' | 'refund' | 'adjustment';
    description: string;
    createdAt: Date;
}): CoinTransactionResponse {
    return row;
}

export function createCoinRepository(db: AppDatabase) {
    return {
        async getAccount(userId: string) {
            const [account] = await db
                .select({ userId: coinAccounts.userId, balance: coinAccounts.balance })
                .from(coinAccounts)
                .where(eq(coinAccounts.userId, userId))
                .limit(1);
            return account ?? null;
        },

        async listTransactions(
            userId: string,
            limit: number,
            skip: number,
        ): Promise<CoinTransactionResponse[]> {
            const rows = await db
                .select({
                    id: coinTransactions.id,
                    userId: coinTransactions.userId,
                    amount: coinTransactions.amount,
                    type: coinTransactions.type,
                    description: coinTransactions.description,
                    createdAt: coinTransactions.createdAt,
                })
                .from(coinTransactions)
                .where(eq(coinTransactions.userId, userId))
                .orderBy(desc(coinTransactions.createdAt), desc(coinTransactions.id))
                .limit(limit)
                .offset(skip);
            return rows.map(toTransaction);
        },

        async listPayments(userId: string, limit: number, skip: number) {
            const rows = await db
                .select({
                    id: payments.id,
                    userId: payments.userId,
                    productId: payments.productId,
                    amount: payments.priceMinor,
                    status: payments.status,
                    transactionId: payments.providerTransactionId,
                    createdAt: payments.createdAt,
                })
                .from(payments)
                .where(eq(payments.userId, userId))
                .orderBy(desc(payments.createdAt), desc(payments.id))
                .limit(limit)
                .offset(skip);
            return rows.map((row) => ({
                ...row,
                transactionId: row.transactionId ?? '',
            }));
        },

        async mockPurchase(
            userId: string,
            input: { requestId: string; productId: string; coins: number },
        ) {
            return db.transaction(async (tx) => {
                const [account] = await tx
                    .select({ balance: coinAccounts.balance })
                    .from(coinAccounts)
                    .where(eq(coinAccounts.userId, userId))
                    .limit(1)
                    .for('update');
                if (!account) return { status: 'account_not_found' as const };

                const key = `mock-payment:${input.requestId}`;
                const [existing] = await tx
                    .select()
                    .from(payments)
                    .where(and(eq(payments.userId, userId), eq(payments.idempotencyKey, key)))
                    .limit(1);
                if (existing) {
                    if (
                        existing.provider !== 'development-mock' ||
                        existing.productId !== input.productId ||
                        existing.coinAmount !== input.coins ||
                        !existing.coinTransactionId
                    ) {
                        return { status: 'idempotency_conflict' as const };
                    }
                    const [transaction] = await tx
                        .select()
                        .from(coinTransactions)
                        .where(eq(coinTransactions.id, existing.coinTransactionId))
                        .limit(1);
                    if (!transaction) throw new Error('Mock payment transaction is missing.');
                    return {
                        status: 'replayed' as const,
                        balance: transaction.balanceAfter,
                        transaction: toTransaction(transaction),
                        payment: {
                            id: existing.id,
                            userId,
                            productId: existing.productId,
                            amount: existing.priceMinor,
                            status: existing.status,
                            transactionId: existing.providerTransactionId ?? '',
                            createdAt: existing.createdAt,
                        },
                    };
                }
                const balance = account.balance + input.coins;
                if (balance > 1_000_000_000) return { status: 'balance_limit' as const };
                const [payment] = await tx
                    .insert(payments)
                    .values({
                        userId,
                        provider: 'development-mock',
                        providerTransactionId: `mock:${userId}:${input.requestId}`,
                        productId: input.productId,
                        priceMinor: 0,
                        coinAmount: input.coins,
                        status: 'succeeded',
                        idempotencyKey: key,
                    })
                    .returning();
                if (!payment) throw new Error('Mock payment insert returned no row.');
                await tx
                    .update(coinAccounts)
                    .set({ balance, updatedAt: new Date() })
                    .where(eq(coinAccounts.userId, userId));
                const [transaction] = await tx
                    .insert(coinTransactions)
                    .values({
                        userId,
                        amount: input.coins,
                        type: 'charge',
                        description: '개발용 테스트 코인 충전',
                        idempotencyKey: key,
                        sourceType: 'mock_payment',
                        sourceId: payment.id,
                        balanceAfter: balance,
                    })
                    .returning();
                if (!transaction) throw new Error('Mock coin transaction insert returned no row.');
                await tx
                    .update(payments)
                    .set({ coinTransactionId: transaction.id })
                    .where(eq(payments.id, payment.id));
                return {
                    status: 'created' as const,
                    balance,
                    transaction: toTransaction(transaction),
                    payment: {
                        id: payment.id,
                        userId,
                        productId: payment.productId,
                        amount: payment.priceMinor,
                        status: payment.status,
                        transactionId: payment.providerTransactionId ?? '',
                        createdAt: payment.createdAt,
                    },
                };
            });
        },

        async spend(userId: string, input: SpendEntry) {
            return db.transaction(async (tx) => {
                const [account] = await tx
                    .select({ balance: coinAccounts.balance })
                    .from(coinAccounts)
                    .where(eq(coinAccounts.userId, userId))
                    .limit(1)
                    .for('update');
                if (!account) return { status: 'account_not_found' as const };

                const [existing] = await tx
                    .select({
                        id: coinTransactions.id,
                        userId: coinTransactions.userId,
                        amount: coinTransactions.amount,
                        type: coinTransactions.type,
                        description: coinTransactions.description,
                        idempotencyKey: coinTransactions.idempotencyKey,
                        balanceAfter: coinTransactions.balanceAfter,
                        createdAt: coinTransactions.createdAt,
                    })
                    .from(coinTransactions)
                    .where(
                        and(
                            eq(coinTransactions.userId, userId),
                            eq(coinTransactions.idempotencyKey, input.requestId),
                        ),
                    )
                    .limit(1);

                if (existing) {
                    if (
                        existing.amount !== -input.amount ||
                        existing.type !== 'spend' ||
                        existing.description !== input.description
                    ) {
                        return { status: 'idempotency_conflict' as const };
                    }
                    return {
                        status: 'replayed' as const,
                        balance: existing.balanceAfter,
                        transaction: toTransaction(existing),
                    };
                }

                if (account.balance < input.amount) {
                    return { status: 'insufficient_balance' as const };
                }

                const balance = account.balance - input.amount;
                await tx
                    .update(coinAccounts)
                    .set({ balance, updatedAt: new Date() })
                    .where(eq(coinAccounts.userId, userId));
                const [transaction] = await tx
                    .insert(coinTransactions)
                    .values({
                        userId,
                        amount: -input.amount,
                        type: 'spend',
                        description: input.description,
                        idempotencyKey: input.requestId,
                        balanceAfter: balance,
                    })
                    .returning({
                        id: coinTransactions.id,
                        userId: coinTransactions.userId,
                        amount: coinTransactions.amount,
                        type: coinTransactions.type,
                        description: coinTransactions.description,
                        createdAt: coinTransactions.createdAt,
                    });
                if (!transaction) throw new Error('Coin transaction insert returned no row.');
                return {
                    status: 'created' as const,
                    balance,
                    transaction: toTransaction(transaction),
                };
            });
        },
    };
}

export type CoinRepository = ReturnType<typeof createCoinRepository>;
