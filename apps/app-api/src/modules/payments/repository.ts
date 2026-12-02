import { createHash } from 'node:crypto';
import { and, eq, gt, isNull, lte, or, sql } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import { coinAccounts, coinTransactions, payments } from '../../db/schema/coins.js';
import { coinProducts, coinProductVersions, refundReviews, revenueCatEvents } from '../../db/schema/payment-operations.js';
import { users } from '../../db/schema/users.js';
import { HttpError } from '../../lib/http-error.js';
import type { RevenueCatDecision } from './classify.js';
import type { RevenueCatWebhook } from './webhook.js';
import { initialCoinProductAmounts } from './products.js';

const maxBalance = 1_000_000_000;

function minorUnits(amount: number | null | undefined, currency: string | null | undefined): number | null {
    if (amount == null || !currency || amount < 0) return null;
    const digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
    if (digits === undefined) throw new Error('Currency fraction digits unavailable.');
    const value = amount * 10 ** digits;
    const rounded = Math.round(value);
    if (Math.abs(value - rounded) > 0.00001 || rounded > 2_147_483_647) return null;
    return rounded;
}

export function createRevenueCatRepository(db: AppDatabase) {
    return {
        async receive(webhook: RevenueCatWebhook, decision: RevenueCatDecision): Promise<void> {
            const event = webhook.event;
            await db.transaction(async (tx) => {
                if (event.transaction_id && event.store && event.environment) {
                    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`rc:${event.environment}:${event.store}:${event.transaction_id}`}, 0))`);
                }
                const [inserted] = await tx.insert(revenueCatEvents).values({
                    eventId: event.id,
                    eventType: event.type,
                    environment: event.environment ?? null,
                    store: event.store ?? null,
                    transactionId: event.transaction_id ?? null,
                    eventAt: new Date(event.event_timestamp_ms),
                    payload: { event, reason: 'reason' in decision ? decision.reason : null },
                    status: decision.kind === 'ignored' ? 'ignored' : 'review',
                    processedAt: new Date(),
                }).onConflictDoNothing().returning({ eventId: revenueCatEvents.eventId });
                if (!inserted) {
                    const [existing] = await tx.select({
                        matches: sql<boolean>`(${revenueCatEvents.payload}->'event') = ${JSON.stringify(event)}::jsonb`,
                    }).from(revenueCatEvents).where(eq(revenueCatEvents.eventId, event.id)).limit(1);
                    if (!existing?.matches) {
                        throw new HttpError(409, 'WEBHOOK_EVENT_CONFLICT', 'Webhook event ID has conflicting data.');
                    }
                    return;
                }
                if (decision.kind === 'ignored' || decision.kind === 'review') return;

                const mark = async (status: 'processed' | 'review', reason: string) => {
                    await tx.update(revenueCatEvents)
                        .set({ status, payload: { event, reason }, processedAt: new Date(), updatedAt: new Date() })
                        .where(eq(revenueCatEvents.eventId, event.id));
                };
                const provider = `revenuecat:SANDBOX:${decision.store}`;
                const [payment] = await tx.select().from(payments).where(and(
                    eq(payments.provider, provider),
                    eq(payments.providerTransactionId, decision.transactionId),
                )).limit(1);

                if (decision.kind === 'purchase') {
                    if (payment) {
                        await mark(
                            payment.userId === decision.userId && payment.storeProductId === decision.productId
                                ? 'processed' : 'review',
                            'existing_transaction',
                        );
                        return;
                    }
                    const earlierEvents = await tx.select({ id: revenueCatEvents.eventId })
                        .from(revenueCatEvents)
                        .where(and(
                            eq(revenueCatEvents.environment, 'SANDBOX'),
                            eq(revenueCatEvents.store, decision.store),
                            eq(revenueCatEvents.transactionId, decision.transactionId),
                            or(eq(revenueCatEvents.eventType, 'CANCELLATION'), eq(revenueCatEvents.eventType, 'REFUND_REVERSED')),
                        )).limit(1);
                    if (earlierEvents.length) {
                        await mark('review', 'earlier_refund_or_reversal');
                        return;
                    }
                    const purchasedAt = new Date(event.purchased_at_ms!);
                    const storeId = decision.store === 'APP_STORE'
                        ? coinProductVersions.appleProductId : coinProductVersions.googleProductId;
                    const products = await tx.select({
                        productCode: coinProducts.productCode,
                        name: coinProductVersions.name,
                        coins: coinProductVersions.coinAmount,
                    }).from(coinProductVersions)
                        .innerJoin(coinProducts, eq(coinProducts.id, coinProductVersions.productId))
                        .where(and(
                            eq(storeId, decision.productId),
                            eq(coinProductVersions.isActive, true),
                            lte(coinProductVersions.validFrom, purchasedAt),
                            or(isNull(coinProductVersions.validUntil), gt(coinProductVersions.validUntil, purchasedAt)),
                        )).limit(2);
                    const product = products[0];
                    if (products.length !== 1 || !product) {
                        await mark('review', 'unknown_or_ambiguous_product');
                        return;
                    }
                    const [user] = await tx.select({ id: users.id }).from(users)
                        .where(and(eq(users.id, decision.userId), isNull(users.deletedAt))).limit(1);
                    if (!user) {
                        await mark('review', 'user_not_found');
                        return;
                    }
                    const [account] = await tx.select().from(coinAccounts)
                        .where(eq(coinAccounts.userId, decision.userId)).for('update').limit(1);
                    const coins = product.coins * (event.quantity ?? 1);
                    if (!account || !Number.isSafeInteger(coins) || coins <= 0 || account.balance + coins > maxBalance) {
                        await mark('review', 'account_or_balance_invalid');
                        return;
                    }
                    const key = createHash('sha256').update(`${provider}:${decision.transactionId}`).digest('hex');
                    const [created] = await tx.insert(payments).values({
                        userId: decision.userId,
                        provider,
                        providerTransactionId: decision.transactionId,
                        productId: product.productCode,
                        productName: product.name,
                        storeProductId: decision.productId,
                        store: decision.store,
                        revenueCatAppUserId: event.app_user_id,
                        environment: 'SANDBOX',
                        purchasedAt,
                        priceMinor: minorUnits(event.price_in_purchased_currency, event.currency),
                        currency: event.currency ?? null,
                        coinAmount: coins,
                        status: 'succeeded',
                        idempotencyKey: `revenuecat:${key}`,
                    }).returning({ id: payments.id });
                    if (!created) throw new Error('Payment insert returned no row.');
                    const balance = account.balance + coins;
                    const [entry] = await tx.insert(coinTransactions).values({
                        userId: decision.userId,
                        amount: coins,
                        type: 'charge',
                        description: 'RevenueCat purchase',
                        idempotencyKey: `payment:${created.id}`,
                        sourceType: 'payment',
                        sourceId: created.id,
                        balanceAfter: balance,
                    }).returning({ id: coinTransactions.id });
                    if (!entry) throw new Error('Coin transaction insert returned no row.');
                    await tx.update(coinAccounts).set({ balance, updatedAt: new Date() }).where(eq(coinAccounts.userId, decision.userId));
                    await tx.update(payments).set({ coinTransactionId: entry.id, updatedAt: new Date() }).where(eq(payments.id, created.id));
                    await mark('processed', 'purchase_credited');
                    return;
                }

                if (!payment || payment.userId !== decision.userId || payment.storeProductId !== decision.productId) {
                    await mark('review', 'payment_not_found_or_mismatched');
                    return;
                }
                const [account] = await tx.select().from(coinAccounts)
                    .where(eq(coinAccounts.userId, decision.userId)).for('update').limit(1);
                if (!account) {
                    await mark('review', 'account_not_found');
                    return;
                }
                const [existingReview] = await tx.select().from(refundReviews)
                    .where(eq(refundReviews.paymentId, payment.id)).limit(1).for('update');
                if (decision.kind === 'refund') {
                    if (existingReview) {
                        await mark(existingReview.status === 'reversed' ? 'review' : 'processed', 'existing_refund');
                        return;
                    }
                    const refundedPrice = minorUnits(
                        event.price_in_purchased_currency == null ? null : -event.price_in_purchased_currency,
                        event.currency,
                    );
                    const fullRefund = payment.priceMinor !== null && payment.priceMinor > 0 &&
                        payment.priceMinor === refundedPrice && payment.currency === event.currency &&
                        initialCoinProductAmounts[payment.productId] === payment.coinAmount && (event.quantity ?? 1) === 1;
                    const canRecover = fullRefund && account.balance >= payment.coinAmount;
                    const [review] = await tx.insert(refundReviews).values({
                        paymentId: payment.id,
                        eventId: event.id,
                        refundCoins: payment.coinAmount,
                        balanceAtRefund: account.balance,
                        recoveredCoins: canRecover ? payment.coinAmount : 0,
                        status: canRecover ? 'automatic' : 'pending',
                    }).returning({ id: refundReviews.id });
                    if (!review) throw new Error('Refund review insert returned no row.');
                    if (canRecover) {
                        const balance = account.balance - payment.coinAmount;
                        const [entry] = await tx.insert(coinTransactions).values({
                            userId: decision.userId,
                            amount: -payment.coinAmount,
                            type: 'refund',
                            description: 'RevenueCat refund',
                            idempotencyKey: `refund:${review.id}`,
                            sourceType: 'payment_refund',
                            sourceId: review.id,
                            balanceAfter: balance,
                        }).returning({ id: coinTransactions.id });
                        if (!entry) throw new Error('Refund transaction insert returned no row.');
                        await tx.update(coinAccounts).set({ balance, updatedAt: new Date() }).where(eq(coinAccounts.userId, decision.userId));
                        await tx.update(refundReviews).set({ coinTransactionId: entry.id }).where(eq(refundReviews.id, review.id));
                    }
                    await tx.update(payments).set({ status: 'refunded', updatedAt: new Date() }).where(eq(payments.id, payment.id));
                    await mark('processed', canRecover ? 'refund_recovered' : fullRefund ? 'refund_insufficient_balance' : 'refund_amount_unverifiable');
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
                        userId: decision.userId,
                        amount: existingReview.recoveredCoins,
                        type: 'adjustment',
                        description: 'RevenueCat refund reversal',
                        idempotencyKey: `refund-reversal:${existingReview.id}`,
                        sourceType: 'refund_reversal',
                        sourceId: existingReview.id,
                        balanceAfter: balance,
                    });
                    await tx.update(coinAccounts).set({ balance, updatedAt: new Date() }).where(eq(coinAccounts.userId, decision.userId));
                }
                await tx.update(refundReviews).set({ status: 'reversed', updatedAt: new Date() }).where(eq(refundReviews.id, existingReview.id));
                await tx.update(payments).set({ status: 'succeeded', updatedAt: new Date() }).where(eq(payments.id, payment.id));
                await mark('processed', 'refund_reversed');
            });
        },
    };
}
