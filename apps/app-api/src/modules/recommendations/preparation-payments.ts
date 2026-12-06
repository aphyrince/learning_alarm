import { randomUUID } from 'node:crypto';
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import { coinAccounts, coinTransactions } from '../../db/schema/coins.js';
import { questionRequestPrices } from '../../db/schema/payment-operations.js';
import { questionPreparations } from '../../db/schema/questions.js';
import { HttpError } from '../../lib/http-error.js';

const priceId = '00000000-0000-4000-8000-000000000001';
const maxBalance = 1_000_000_000;

export function createPreparationPayments(db: AppDatabase) {
    return {
        async reserve(userId: string, input: { localAlarmId: string; requestId: string; requestHash: string }) {
            return db.transaction(async (tx) => {
                await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);
                const [previous] = await tx.select().from(questionPreparations)
                    .where(and(eq(questionPreparations.userId, userId), eq(questionPreparations.requestId, input.requestId)))
                    .limit(1);
                if (previous) {
                    if (previous.localAlarmId !== input.localAlarmId || previous.requestHash !== input.requestHash) {
                        throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Request ID was already used with different data.');
                    }
                    return { preparation: previous, created: false };
                }
                const [open] = await tx.select({ id: questionPreparations.id }).from(questionPreparations)
                    .where(and(eq(questionPreparations.userId, userId),
                        eq(questionPreparations.localAlarmId, input.localAlarmId),
                        inArray(questionPreparations.status, ['pending', 'ready'])))
                    .limit(1);
                if (open) {
                    const [existingOpen] = await tx.select().from(questionPreparations)
                        .where(eq(questionPreparations.id, open.id)).limit(1);
                    if (!existingOpen) throw new Error('Open question preparation disappeared.');
                    if (existingOpen.requestHash !== input.requestHash) {
                        throw new HttpError(409, 'PREPARATION_EXISTS', 'Cancel the existing preparation before changing alarm settings.');
                    }
                    return { preparation: existingOpen, created: false };
                }
                const [price] = await tx.select().from(questionRequestPrices)
                    .where(eq(questionRequestPrices.id, priceId)).limit(1);
                if (!price) throw new Error('Question request price is not configured.');
                const [account] = await tx.select({ balance: coinAccounts.balance }).from(coinAccounts)
                    .where(eq(coinAccounts.userId, userId)).limit(1).for('update');
                if (!account) throw new HttpError(404, 'COIN_ACCOUNT_NOT_FOUND', 'Coin account not found.');
                const total = price.price + price.penalty;
                if (account.balance < total) throw new HttpError(409, 'INSUFFICIENT_BALANCE', 'Insufficient coin balance.');
                const balanceAfter = account.balance - total;
                const id = randomUUID();
                await tx.update(questionPreparations).set({ status: 'cancelled', updatedAt: new Date() })
                    .where(and(eq(questionPreparations.userId, userId),
                        eq(questionPreparations.localAlarmId, input.localAlarmId),
                        eq(questionPreparations.status, 'held'),
                        ne(questionPreparations.requestHash, input.requestHash)));
                const [preparation] = await tx.insert(questionPreparations).values({
                    id, userId, ...input, requestPrice: price.price, penalty: price.penalty,
                }).returning();
                if (!preparation) throw new Error('Question preparation insert returned no row.');
                await tx.update(coinAccounts).set({ balance: balanceAfter, updatedAt: new Date() })
                    .where(eq(coinAccounts.userId, userId));
                await tx.insert(coinTransactions).values({
                    userId, amount: -total, type: 'spend', description: '문제 요청 및 페널티 선차감',
                    idempotencyKey: `preparation-charge:${id}`, sourceType: 'preparation_charge',
                    sourceId: id, balanceAfter,
                });
                return { preparation, created: true };
            });
        },
        async fail(userId: string, id: string) {
            return this.refund(userId, id, 'full');
        },
        // 알람을 끄면 준비된 문제를 보류하고 페널티만 돌려준다. 준비 비용은 돌려주지 않는다.
        async hold(userId: string, id: string) {
            return this.refund(userId, id, 'hold');
        },
        async refund(userId: string, id: string, kind: 'full' | 'penalty' | 'hold') {
            return db.transaction(async (tx) => {
                const [preparation] = await tx.select().from(questionPreparations)
                    .where(and(eq(questionPreparations.userId, userId), eq(questionPreparations.id, id)))
                    .limit(1).for('update');
                if (!preparation) throw new HttpError(404, 'PREPARATION_NOT_FOUND', 'Preparation not found.');
                if (preparation.status === 'held') {
                    if (kind === 'hold') return preparation;
                    // 보류 중인 문제를 버릴 때는 이미 페널티를 돌려줬으므로 추가 환불이 없다.
                    const [discarded] = await tx.update(questionPreparations)
                        .set({ status: 'cancelled', updatedAt: new Date() })
                        .where(eq(questionPreparations.id, id)).returning();
                    return discarded ?? preparation;
                }
                if (['failed', 'cancelled', 'settled'].includes(preparation.status)) return preparation;
                if (kind === 'full' && preparation.status !== 'pending') throw new HttpError(409, 'PREPARATION_STATE_CONFLICT', 'Only a pending preparation can be fully refunded.');
                if (kind === 'hold' && preparation.status !== 'ready') throw new HttpError(409, 'PREPARATION_STATE_CONFLICT', 'Only a ready preparation can be held.');
                const refundKey = kind === 'full'
                    ? `preparation-failure:${id}`
                    : kind === 'penalty'
                        ? `preparation-penalty:${id}`
                        : `preparation-hold:${id}:${preparation.updatedAt.getTime()}`;
                const [alreadyRefunded] = await tx.select({ id: coinTransactions.id }).from(coinTransactions)
                    .where(and(eq(coinTransactions.userId, userId), eq(coinTransactions.idempotencyKey, refundKey))).limit(1);
                if (alreadyRefunded) return preparation;
                const [account] = await tx.select({ balance: coinAccounts.balance }).from(coinAccounts)
                    .where(eq(coinAccounts.userId, userId)).limit(1).for('update');
                if (!account) throw new HttpError(404, 'COIN_ACCOUNT_NOT_FOUND', 'Coin account not found.');
                const amount = kind === 'full' ? preparation.requestPrice + preparation.penalty : preparation.penalty;
                const balanceAfter = account.balance + amount;
                if (balanceAfter > maxBalance) throw new HttpError(409, 'COIN_BALANCE_LIMIT', 'Coin balance limit reached.');
                await tx.update(coinAccounts).set({ balance: balanceAfter, updatedAt: new Date() })
                    .where(eq(coinAccounts.userId, userId));
                await tx.insert(coinTransactions).values({
                    userId, amount, type: 'refund',
                    description: kind === 'full' ? '문제 준비 실패 환불' : '문제 페널티 환불',
                    idempotencyKey: refundKey,
                    ...(kind === 'hold'
                        ? { sourceType: 'preparation_hold' }
                        : { sourceType: kind === 'full' ? 'preparation_failure' : 'preparation_penalty', sourceId: id }),
                    balanceAfter,
                });
                const nextStatus = kind === 'full' ? 'failed' : kind === 'hold' ? 'held' : 'cancelled';
                const [updated] = await tx.update(questionPreparations).set({ status: nextStatus, updatedAt: new Date() })
                    .where(eq(questionPreparations.id, id)).returning();
                if (!updated) throw new Error('Question preparation update returned no row.');
                return updated;
            });
        },
        // 같은 설정으로 다시 켠 알람이 보류했던 문제를 이어 쓴다. 준비 비용은 없고 페널티만 다시 예약한다.
        async resume(userId: string, localAlarmId: string, requestHash: string) {
            return db.transaction(async (tx) => {
                await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);
                const [open] = await tx.select().from(questionPreparations)
                    .where(and(eq(questionPreparations.userId, userId),
                        eq(questionPreparations.localAlarmId, localAlarmId),
                        inArray(questionPreparations.status, ['pending', 'ready'])))
                    .limit(1);
                if (open) return open.requestHash === requestHash ? open : null;
                const [held] = await tx.select().from(questionPreparations)
                    .where(and(eq(questionPreparations.userId, userId),
                        eq(questionPreparations.localAlarmId, localAlarmId),
                        eq(questionPreparations.status, 'held'),
                        eq(questionPreparations.requestHash, requestHash)))
                    .orderBy(desc(questionPreparations.updatedAt)).limit(1).for('update');
                if (!held) return null;
                const [account] = await tx.select({ balance: coinAccounts.balance }).from(coinAccounts)
                    .where(eq(coinAccounts.userId, userId)).limit(1).for('update');
                if (!account) throw new HttpError(404, 'COIN_ACCOUNT_NOT_FOUND', 'Coin account not found.');
                if (account.balance < held.penalty) throw new HttpError(409, 'INSUFFICIENT_BALANCE', 'Insufficient coin balance.');
                const balanceAfter = account.balance - held.penalty;
                await tx.update(coinAccounts).set({ balance: balanceAfter, updatedAt: new Date() })
                    .where(eq(coinAccounts.userId, userId));
                await tx.insert(coinTransactions).values({
                    userId, amount: -held.penalty, type: 'spend', description: '보류된 문제 재사용 페널티 선차감',
                    idempotencyKey: `preparation-resume:${held.id}:${held.updatedAt.getTime()}`,
                    sourceType: 'preparation_resume', balanceAfter,
                });
                const [resumed] = await tx.update(questionPreparations)
                    .set({ status: 'ready', updatedAt: new Date() })
                    .where(eq(questionPreparations.id, held.id)).returning();
                if (!resumed) throw new Error('Question preparation resume returned no row.');
                return resumed;
            });
        },
        // 설정이 바뀌거나 알람이 삭제되면 보류 중인 문제를 버린다.
        async discardHeld(userId: string, localAlarmId: string) {
            await db.update(questionPreparations).set({ status: 'cancelled', updatedAt: new Date() })
                .where(and(eq(questionPreparations.userId, userId),
                    eq(questionPreparations.localAlarmId, localAlarmId),
                    eq(questionPreparations.status, 'held')));
        },
        async attach(userId: string, id: string, recommendationId: string, status: 'ready' | 'pending') {
            const [updated] = await db.update(questionPreparations)
                .set({ recommendationId, status, updatedAt: new Date() })
                .where(and(eq(questionPreparations.userId, userId), eq(questionPreparations.id, id), eq(questionPreparations.status, 'pending')))
                .returning();
            if (updated) return updated;
            const [existing] = await db.select().from(questionPreparations)
                .where(and(eq(questionPreparations.userId, userId), eq(questionPreparations.id, id))).limit(1);
            if (!existing || existing.recommendationId !== recommendationId) throw new HttpError(409, 'PREPARATION_STATE_CONFLICT', 'Preparation could not be attached.');
            return existing;
        },
        async findOpen(userId: string, localAlarmId: string) {
            const [preparation] = await db.select().from(questionPreparations)
                .where(and(eq(questionPreparations.userId, userId), eq(questionPreparations.localAlarmId, localAlarmId),
                    inArray(questionPreparations.status, ['pending', 'ready'])))
                .limit(1);
            return preparation ?? null;
        },
    };
}
