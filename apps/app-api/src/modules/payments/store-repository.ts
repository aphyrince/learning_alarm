import { createHash } from 'node:crypto';
import { and, eq, gt, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import { coinAccounts, coinTransactions, payments } from '../../db/schema/coins.js';
import {
    coinProducts,
    coinProductVersions,
    refundReviews,
    storeEvents,
} from '../../db/schema/payment-operations.js';
import { users } from '../../db/schema/users.js';
import { HttpError } from '../../lib/http-error.js';
import { initialCoinProductAmounts } from './products.js';
import type { StoreNotification, StoreName, StoreEnvironment, VerifiedPurchase } from './store-types.js';

const maxBalance = 1_000_000_000;
const refundTypes = ['REFUND', 'REVOKE', 'REFUND_REVERSED', 'VOIDED_PURCHASE'];

export interface CreditedPurchase {
    balance: number;
    transaction: {
        id: string;
        userId: string;
        amount: number;
        type: 'charge' | 'spend' | 'reward' | 'refund' | 'adjustment';
        description: string;
        createdAt: Date;
    };
    payment: {
        id: string;
        userId: string;
        productId: string;
        amount: number | null;
        status: 'pending' | 'succeeded' | 'failed' | 'refunded';
        transactionId: string;
        createdAt: Date;
    };
}

export type CreditResult =
    | ({ status: 'credited' | 'replayed' } & CreditedPurchase)
    | {
          status:
              | 'conflict'
              | 'refunded'
              | 'unknown_product'
              | 'account_not_found'
              | 'balance_limit';
      };

function lockKey(environment: string, store: string, transactionId: string): string {
    return `store:${environment}:${store}:${transactionId}`;
}

export function providerName(environment: StoreEnvironment, store: StoreName): string {
    return `store:${environment}:${store}`;
}

export function createStoreRepository(db: AppDatabase) {
    return {
        async creditPurchase(userId: string, purchase: VerifiedPurchase): Promise<CreditResult> {
            return db.transaction(async (tx): Promise<CreditResult> => {
                await tx.execute(
                    sql`select pg_advisory_xact_lock(hashtextextended(${lockKey(purchase.environment, purchase.store, purchase.transactionId)}, 0))`,
                );
                const provider = providerName(purchase.environment, purchase.store);
                const [existing] = await tx
                    .select()
                    .from(payments)
                    .where(
                        and(
                            eq(payments.provider, provider),
                            eq(payments.providerTransactionId, purchase.transactionId),
                        ),
                    )
                    .limit(1);
                const toResult = async (
                    status: 'credited' | 'replayed',
                    payment: typeof payments.$inferSelect,
                    transaction: typeof coinTransactions.$inferSelect,
                ): Promise<CreditResult> => {
                    const [account] = await tx
                        .select({ balance: coinAccounts.balance })
                        .from(coinAccounts)
                        .where(eq(coinAccounts.userId, userId))
                        .limit(1);
                    return {
                        status,
                        balance: account?.balance ?? transaction.balanceAfter,
                        transaction: {
                            id: transaction.id,
                            userId: transaction.userId,
                            amount: transaction.amount,
                            type: transaction.type,
                            description: transaction.description,
                            createdAt: transaction.createdAt,
                        },
                        payment: {
                            id: payment.id,
                            userId: payment.userId,
                            productId: payment.productId,
                            amount: payment.priceMinor,
                            status: payment.status,
                            transactionId: payment.providerTransactionId ?? '',
                            createdAt: payment.createdAt,
                        },
                    };
                };

                if (existing) {
                    if (
                        existing.userId !== userId ||
                        existing.storeProductId !== purchase.storeProductId ||
                        !existing.coinTransactionId
                    ) {
                        return { status: 'conflict' };
                    }
                    if (existing.status === 'refunded') return { status: 'refunded' };
                    const [entry] = await tx
                        .select()
                        .from(coinTransactions)
                        .where(eq(coinTransactions.id, existing.coinTransactionId))
                        .limit(1);
                    if (!entry) throw new Error('Store payment transaction is missing.');
                    return toResult('replayed', existing, entry);
                }

                const earlierRefunds = await tx
                    .select({ id: storeEvents.eventId })
                    .from(storeEvents)
                    .where(
                        and(
                            eq(storeEvents.environment, purchase.environment),
                            eq(storeEvents.store, purchase.store),
                            eq(storeEvents.transactionId, purchase.transactionId),
                            inArray(storeEvents.eventType, refundTypes),
                        ),
                    )
                    .limit(1);
                if (earlierRefunds.length) return { status: 'refunded' };

                const storeId =
                    purchase.store === 'APP_STORE'
                        ? coinProductVersions.appleProductId
                        : coinProductVersions.googleProductId;
                const products = await tx
                    .select({
                        productCode: coinProducts.productCode,
                        name: coinProductVersions.name,
                        coins: coinProductVersions.coinAmount,
                    })
                    .from(coinProductVersions)
                    .innerJoin(coinProducts, eq(coinProducts.id, coinProductVersions.productId))
                    .where(
                        and(
                            eq(storeId, purchase.storeProductId),
                            eq(coinProductVersions.isActive, true),
                            lte(coinProductVersions.validFrom, purchase.purchasedAt),
                            or(
                                isNull(coinProductVersions.validUntil),
                                gt(coinProductVersions.validUntil, purchase.purchasedAt),
                            ),
                        ),
                    )
                    .limit(2);
                const product = products[0];
                if (products.length !== 1 || !product) return { status: 'unknown_product' };

                const [user] = await tx
                    .select({ id: users.id })
                    .from(users)
                    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
                    .limit(1);
                const [account] = user
                    ? await tx
                          .select()
                          .from(coinAccounts)
                          .where(eq(coinAccounts.userId, userId))
                          .for('update')
                          .limit(1)
                    : [];
                if (!account) return { status: 'account_not_found' };
                const coins = product.coins * purchase.quantity;
                if (!Number.isSafeInteger(coins) || coins <= 0 || account.balance + coins > maxBalance) {
                    return { status: 'balance_limit' };
                }

                const key = createHash('sha256')
                    .update(`${provider}:${purchase.transactionId}`)
                    .digest('hex');
                const [payment] = await tx
                    .insert(payments)
                    .values({
                        userId,
                        provider,
                        providerTransactionId: purchase.transactionId,
                        productId: product.productCode,
                        productName: product.name,
                        storeProductId: purchase.storeProductId,
                        store: purchase.store,
                        storeAccountRef: purchase.accountRef,
                        environment: purchase.environment,
                        purchasedAt: purchase.purchasedAt,
                        priceMinor: purchase.priceMinor,
                        currency: purchase.currency,
                        coinAmount: coins,
                        status: 'succeeded',
                        idempotencyKey: `store:${key}`,
                    })
                    .returning();
                if (!payment) throw new Error('Payment insert returned no row.');
                const balance = account.balance + coins;
                const [entry] = await tx
                    .insert(coinTransactions)
                    .values({
                        userId,
                        amount: coins,
                        type: 'charge',
                        description: 'Store purchase',
                        idempotencyKey: `payment:${payment.id}`,
                        sourceType: 'payment',
                        sourceId: payment.id,
                        balanceAfter: balance,
                    })
                    .returning();
                if (!entry) throw new Error('Coin transaction insert returned no row.');
                await tx
                    .update(coinAccounts)
                    .set({ balance, updatedAt: new Date() })
                    .where(eq(coinAccounts.userId, userId));
                const [linked] = await tx
                    .update(payments)
                    .set({ coinTransactionId: entry.id, updatedAt: new Date() })
                    .where(eq(payments.id, payment.id))
                    .returning();
                return toResult('credited', linked ?? payment, entry);
            });
        },

        async receiveNotification(notification: StoreNotification): Promise<void> {
            await db.transaction(async (tx) => {
                const environment = notification.environment;
                if (notification.transactionId && environment) {
                    await tx.execute(
                        sql`select pg_advisory_xact_lock(hashtextextended(${lockKey(environment, notification.store, notification.transactionId)}, 0))`,
                    );
                }
                const summary = {
                    id: notification.id,
                    type: notification.type,
                    kind: notification.kind,
                    store: notification.store,
                    environment: notification.environment,
                    transactionId: notification.transactionId,
                    storeProductId: notification.storeProductId,
                    eventAt: notification.eventAt.toISOString(),
                };
                const [inserted] = await tx
                    .insert(storeEvents)
                    .values({
                        eventId: notification.id,
                        eventType: notification.type,
                        environment,
                        store: notification.store,
                        transactionId: notification.transactionId,
                        eventAt: notification.eventAt,
                        payload: { notification: summary, reason: notification.reason ?? null },
                        status: notification.kind === 'ignored' ? 'ignored' : 'review',
                        processedAt: new Date(),
                    })
                    .onConflictDoNothing()
                    .returning({ eventId: storeEvents.eventId });
                if (!inserted) {
                    const [existing] = await tx
                        .select({
                            matches: sql<boolean>`(${storeEvents.payload}->'notification') = ${JSON.stringify(summary)}::jsonb`,
                        })
                        .from(storeEvents)
                        .where(eq(storeEvents.eventId, notification.id))
                        .limit(1);
                    if (!existing?.matches) {
                        throw new HttpError(
                            409,
                            'STORE_EVENT_CONFLICT',
                            'Notification ID has conflicting data.',
                        );
                    }
                    return;
                }
                if (
                    (notification.kind !== 'refund' && notification.kind !== 'refund_reversed') ||
                    !notification.transactionId ||
                    !environment
                ) {
                    return;
                }

                const mark = async (status: 'processed' | 'review', reason: string) => {
                    await tx
                        .update(storeEvents)
                        .set({
                            status,
                            payload: { notification: summary, reason },
                            processedAt: new Date(),
                            updatedAt: new Date(),
                        })
                        .where(eq(storeEvents.eventId, notification.id));
                };
                const [payment] = await tx
                    .select()
                    .from(payments)
                    .where(
                        and(
                            eq(payments.provider, providerName(environment, notification.store)),
                            eq(payments.providerTransactionId, notification.transactionId),
                        ),
                    )
                    .limit(1);
                if (
                    !payment ||
                    (notification.storeProductId !== null &&
                        payment.storeProductId !== notification.storeProductId)
                ) {
                    await mark('review', 'payment_not_found_or_mismatched');
                    return;
                }
                const [account] = await tx
                    .select()
                    .from(coinAccounts)
                    .where(eq(coinAccounts.userId, payment.userId))
                    .for('update')
                    .limit(1);
                if (!account) {
                    await mark('review', 'account_not_found');
                    return;
                }
                const [existingReview] = await tx
                    .select()
                    .from(refundReviews)
                    .where(eq(refundReviews.paymentId, payment.id))
                    .limit(1)
                    .for('update');

                if (notification.kind === 'refund') {
                    if (existingReview) {
                        await mark(
                            existingReview.status === 'reversed' ? 'review' : 'processed',
                            'existing_refund',
                        );
                        return;
                    }
                    // Store refunds and voids always cover the whole single-unit purchase.
                    const fullRefund =
                        initialCoinProductAmounts[payment.productId] === payment.coinAmount;
                    const canRecover = fullRefund && account.balance >= payment.coinAmount;
                    const [review] = await tx
                        .insert(refundReviews)
                        .values({
                            paymentId: payment.id,
                            eventId: notification.id,
                            refundCoins: payment.coinAmount,
                            balanceAtRefund: account.balance,
                            recoveredCoins: canRecover ? payment.coinAmount : 0,
                            status: canRecover ? 'automatic' : 'pending',
                        })
                        .returning({ id: refundReviews.id });
                    if (!review) throw new Error('Refund review insert returned no row.');
                    if (canRecover) {
                        const balance = account.balance - payment.coinAmount;
                        const [entry] = await tx
                            .insert(coinTransactions)
                            .values({
                                userId: payment.userId,
                                amount: -payment.coinAmount,
                                type: 'refund',
                                description: 'Store refund',
                                idempotencyKey: `refund:${review.id}`,
                                sourceType: 'payment_refund',
                                sourceId: review.id,
                                balanceAfter: balance,
                            })
                            .returning({ id: coinTransactions.id });
                        if (!entry) throw new Error('Refund transaction insert returned no row.');
                        await tx
                            .update(coinAccounts)
                            .set({ balance, updatedAt: new Date() })
                            .where(eq(coinAccounts.userId, payment.userId));
                        await tx
                            .update(refundReviews)
                            .set({ coinTransactionId: entry.id })
                            .where(eq(refundReviews.id, review.id));
                    }
                    await tx
                        .update(payments)
                        .set({ status: 'refunded', updatedAt: new Date() })
                        .where(eq(payments.id, payment.id));
                    await mark(
                        'processed',
                        canRecover
                            ? 'refund_recovered'
                            : fullRefund
                              ? 'refund_insufficient_balance'
                              : 'refund_amount_unverifiable',
                    );
                    return;
                }

                if (!existingReview) {
                    await mark('review', 'refund_not_found');
                    return;
                }
                if (existingReview.status === 'reversed') {
                    await mark('processed', 'already_reversed');
                    return;
                }
                if (account.balance + existingReview.recoveredCoins > maxBalance) {
                    await mark('review', 'reversal_exceeds_balance_limit');
                    return;
                }
                if (existingReview.recoveredCoins > 0) {
                    const balance = account.balance + existingReview.recoveredCoins;
                    await tx.insert(coinTransactions).values({
                        userId: payment.userId,
                        amount: existingReview.recoveredCoins,
                        type: 'adjustment',
                        description: 'Store refund reversal',
                        idempotencyKey: `refund-reversal:${existingReview.id}`,
                        sourceType: 'refund_reversal',
                        sourceId: existingReview.id,
                        balanceAfter: balance,
                    });
                    await tx
                        .update(coinAccounts)
                        .set({ balance, updatedAt: new Date() })
                        .where(eq(coinAccounts.userId, payment.userId));
                }
                await tx
                    .update(refundReviews)
                    .set({ status: 'reversed', updatedAt: new Date() })
                    .where(eq(refundReviews.id, existingReview.id));
                await tx
                    .update(payments)
                    .set({ status: 'succeeded', updatedAt: new Date() })
                    .where(eq(payments.id, payment.id));
                await mark('processed', 'refund_reversed');
            });
        },
    };
}

export type StoreRepository = ReturnType<typeof createStoreRepository>;
