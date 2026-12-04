import { eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { AppDatabase } from '../../db/client.js';
import { adminAuditLogs, questionRequestPrices } from '../../db/schema/payment-operations.js';
import { HttpError } from '../../lib/http-error.js';

const priceId = '00000000-0000-4000-8000-000000000001';
export const questionPriceInputSchema = z.object({
    price: z.number().int().min(1).max(1_000_000),
    penalty: z.number().int().min(1).max(1_000_000),
    reason: z.string().trim().min(1).max(1000),
}).strict();
const outputSchema = z.object({
    price: z.number().int().min(1).max(1_000_000),
    penalty: z.number().int().min(1).max(1_000_000),
    updatedAt: z.date(),
});
type PriceInput = z.infer<typeof questionPriceInputSchema>;

export function createQuestionPriceRepository(db: AppDatabase) {
    return {
        async get() {
            const [current] = await db.select({ price: questionRequestPrices.price, penalty: questionRequestPrices.penalty, updatedAt: questionRequestPrices.updatedAt })
                .from(questionRequestPrices).where(eq(questionRequestPrices.id, priceId)).limit(1);
            if (!current) throw new Error('Question request price is not configured.');
            return current;
        },
        async update(actorUserId: string, input: PriceInput) {
            return db.transaction(async (tx) => {
                const [previous] = await tx.select({ price: questionRequestPrices.price, penalty: questionRequestPrices.penalty })
                    .from(questionRequestPrices).where(eq(questionRequestPrices.id, priceId)).for('update').limit(1);
                if (!previous) throw new Error('Question request price is not configured.');
                const [updated] = await tx.update(questionRequestPrices)
                    .set({ price: input.price, penalty: input.penalty, updatedAt: new Date() })
                    .where(eq(questionRequestPrices.id, priceId))
                    .returning({ price: questionRequestPrices.price, penalty: questionRequestPrices.penalty, updatedAt: questionRequestPrices.updatedAt });
                if (!updated) throw new Error('Question request price update failed.');
                await tx.insert(adminAuditLogs).values({
                    actorUserId, action: 'question_request_price_updated', targetType: 'question_request_price',
                    targetId: priceId, reason: input.reason,
                    details: { previousPrice: previous.price, price: input.price, previousPenalty: previous.penalty, penalty: input.penalty },
                });
                return updated;
            });
        },
    };
}

export function createQuestionPriceService(repository: ReturnType<typeof createQuestionPriceRepository>) {
    return {
        async get() { return outputSchema.parse(await repository.get()); },
        async update(userId: string, input: PriceInput) {
            return outputSchema.parse(await repository.update(userId, input));
        },
    };
}

export const questionPriceAdminRoutes: FastifyPluginAsync<{ service: ReturnType<typeof createQuestionPriceService> }> =
    async (app, { service }) => {
        app.addHook('onRequest', async (request) => {
            if (!request.userId || request.userRole !== 'admin') {
                throw new HttpError(403, 'ADMIN_REQUIRED', 'Administrator access required.');
            }
        });
        app.get('/admin/question-request-price', async () => service.get());
        app.put('/admin/question-request-price', async (request) => {
            if (!request.userId) throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
            return service.update(request.userId, questionPriceInputSchema.parse(request.body));
        });
    };
