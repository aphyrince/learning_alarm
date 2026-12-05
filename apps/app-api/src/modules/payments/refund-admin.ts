import { and, desc, eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { AppDatabase } from '../../db/client.js';
import { coinAccounts, coinTransactions, payments } from '../../db/schema/coins.js';
import { adminAuditLogs, refundReviews } from '../../db/schema/payment-operations.js';
import { HttpError } from '../../lib/http-error.js';

const reason = z.string().trim().min(1).max(1000);
export const decisionSchema = z.discriminatedUnion('decision', [
    z
        .object({
            decision: z.literal('approved'),
            amount: z.number().int().positive().max(1_000_000_000),
            reason,
        })
        .strict(),
    z.object({ decision: z.literal('rejected'), reason }).strict(),
]);
type Decision = z.infer<typeof decisionSchema>;
const reviewSchema = z.object({
    id: z.uuid(),
    paymentId: z.uuid(),
    userId: z.uuid(),
    refundCoins: z.number().int().positive(),
    recoveredCoins: z.number().int().nonnegative(),
    balanceAtRefund: z.number().int().nonnegative(),
    status: z.string(),
    createdAt: z.date(),
});

export function createRefundAdminRepository(db: AppDatabase) {
    return {
        list(limit: number, skip: number) {
            return db
                .select({
                    id: refundReviews.id,
                    paymentId: refundReviews.paymentId,
                    userId: payments.userId,
                    refundCoins: refundReviews.refundCoins,
                    recoveredCoins: refundReviews.recoveredCoins,
                    balanceAtRefund: refundReviews.balanceAtRefund,
                    status: refundReviews.status,
                    createdAt: refundReviews.createdAt,
                })
                .from(refundReviews)
                .innerJoin(payments, eq(payments.id, refundReviews.paymentId))
                .where(eq(refundReviews.status, 'pending'))
                .orderBy(desc(refundReviews.createdAt), desc(refundReviews.id))
                .limit(limit)
                .offset(skip);
        },

        async decide(actorUserId: string, reviewId: string, input: Decision) {
            return db.transaction(async (tx) => {
                const [target] = await tx
                    .select({ userId: payments.userId })
                    .from(refundReviews)
                    .innerJoin(payments, eq(payments.id, refundReviews.paymentId))
                    .where(eq(refundReviews.id, reviewId))
                    .limit(1);
                if (!target) return 'not_found' as const;
                const [account] = await tx
                    .select()
                    .from(coinAccounts)
                    .where(eq(coinAccounts.userId, target.userId))
                    .limit(1)
                    .for('update');
                if (!account) return 'not_found' as const;
                const [review] = await tx
                    .select()
                    .from(refundReviews)
                    .where(eq(refundReviews.id, reviewId))
                    .limit(1)
                    .for('update');
                if (!review || review.status !== 'pending') return 'conflict' as const;

                let entryId: string | null = null;
                let recovered = 0;
                if (input.decision === 'approved') {
                    if (
                        input.amount > review.refundCoins - review.recoveredCoins ||
                        input.amount > account.balance
                    ) {
                        return 'invalid_amount' as const;
                    }
                    const balance = account.balance - input.amount;
                    const [entry] = await tx
                        .insert(coinTransactions)
                        .values({
                            userId: target.userId,
                            amount: -input.amount,
                            type: 'refund',
                            description: 'RevenueCat refund review',
                            idempotencyKey: `refund:${review.id}`,
                            sourceType: 'payment_refund',
                            sourceId: review.id,
                            balanceAfter: balance,
                        })
                        .returning({ id: coinTransactions.id });
                    if (!entry) throw new Error('Refund transaction insert returned no row.');
                    entryId = entry.id;
                    recovered = input.amount;
                    await tx
                        .update(coinAccounts)
                        .set({ balance, updatedAt: new Date() })
                        .where(eq(coinAccounts.userId, target.userId));
                }
                const now = new Date();
                await tx
                    .update(refundReviews)
                    .set({
                        status: input.decision,
                        reviewedBy: actorUserId,
                        reviewReason: input.reason,
                        reviewedAt: now,
                        updatedAt: now,
                        recoveredCoins: review.recoveredCoins + recovered,
                        coinTransactionId: entryId,
                    })
                    .where(
                        and(eq(refundReviews.id, reviewId), eq(refundReviews.status, 'pending')),
                    );
                await tx.insert(adminAuditLogs).values({
                    actorUserId,
                    action: `refund_${input.decision}`,
                    targetType: 'refund_review',
                    targetId: reviewId,
                    reason: input.reason,
                    details: {
                        paymentId: review.paymentId,
                        recoveredCoins: recovered,
                        outstandingCoins: review.refundCoins - review.recoveredCoins - recovered,
                    },
                });
                return 'updated' as const;
            });
        },
    };
}

export function createRefundAdminService(
    repository: ReturnType<typeof createRefundAdminRepository>,
) {
    return {
        async list(limit: number, skip: number) {
            return z.array(reviewSchema).parse(await repository.list(limit, skip));
        },
        async decide(actorUserId: string, reviewId: string, input: Decision) {
            const result = await repository.decide(actorUserId, reviewId, input);
            if (result === 'not_found')
                throw new HttpError(404, 'REFUND_NOT_FOUND', 'Refund review not found.');
            if (result === 'conflict')
                throw new HttpError(
                    409,
                    'REFUND_ALREADY_REVIEWED',
                    'Refund review is no longer pending.',
                );
            if (result === 'invalid_amount')
                throw new HttpError(
                    409,
                    'INVALID_REFUND_AMOUNT',
                    'Recovery exceeds the outstanding amount or balance.',
                );
        },
    };
}

export const refundAdminRoutes: FastifyPluginAsync<{
    service: ReturnType<typeof createRefundAdminService>;
}> = async (app, { service }) => {
    app.addHook('onRequest', async (request) => {
        if (!request.userId || request.userRole !== 'admin') {
            throw new HttpError(403, 'ADMIN_REQUIRED', 'Administrator access required.');
        }
    });
    app.get('/admin/refunds', async (request) => {
        const query = z
            .object({
                limit: z.coerce.number().int().min(1).max(100).default(50),
                skip: z.coerce.number().int().min(0).max(100_000).default(0),
            })
            .strict()
            .parse(request.query);
        return service.list(query.limit, query.skip);
    });
    app.post('/admin/refunds/:id', async (request, reply) => {
        const { id } = z.object({ id: z.uuid() }).parse(request.params);
        const input = decisionSchema.parse(request.body);
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        await service.decide(request.userId, id, input);
        return reply.code(204).send();
    });
};
