import { and, desc, eq, gt, isNull, ne, or, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { AppDatabase } from '../../db/client.js';
import {
    adminAuditLogs,
    coinProducts,
    coinProductVersions,
} from '../../db/schema/payment-operations.js';
import { HttpError } from '../../lib/http-error.js';
import { initialCoinProductAmounts } from './products.js';

const codeSchema = z.enum(['coin_100', 'coin_500', 'coin_1000']);
export const productInputSchema = z
    .object({
        name: z.string().trim().min(1).max(120),
        description: z.string().trim().max(1000),
        coinAmount: z.number().int().min(1).max(1_000_000),
        appleProductId: z.string().trim().min(1).max(255).nullable(),
        googleProductId: z.string().trim().min(1).max(255).nullable(),
        isActive: z.boolean(),
        displayOrder: z.number().int().min(0).max(10000),
        reason: z.string().trim().min(1).max(1000),
    })
    .strict()
    .refine(
        (value) =>
            !value.isActive || value.appleProductId !== null || value.googleProductId !== null,
        { message: 'An active product needs a store product ID.' },
    );
type ProductInput = z.infer<typeof productInputSchema>;
type ProductCode = z.infer<typeof codeSchema>;
const productVersionSchema = z.object({
    productCode: z.string().min(1),
    versionId: z.uuid(),
    name: z.string().min(1),
    coinAmount: z.number().int().positive(),
    appleProductId: z.string().nullable(),
    googleProductId: z.string().nullable(),
    isActive: z.boolean(),
    displayOrder: z.number().int(),
    validFrom: z.date(),
    validUntil: z.date().nullable(),
});

export function createProductAdminRepository(db: AppDatabase) {
    return {
        list(limit: number, skip: number) {
            return db
                .select({
                    productCode: coinProducts.productCode,
                    versionId: coinProductVersions.id,
                    name: coinProductVersions.name,
                    coinAmount: coinProductVersions.coinAmount,
                    appleProductId: coinProductVersions.appleProductId,
                    googleProductId: coinProductVersions.googleProductId,
                    isActive: coinProductVersions.isActive,
                    displayOrder: coinProductVersions.displayOrder,
                    validFrom: coinProductVersions.validFrom,
                    validUntil: coinProductVersions.validUntil,
                })
                .from(coinProductVersions)
                .innerJoin(coinProducts, eq(coinProducts.id, coinProductVersions.productId))
                .orderBy(desc(coinProductVersions.validFrom), desc(coinProductVersions.id))
                .limit(limit)
                .offset(skip);
        },

        async put(actorUserId: string, productCode: ProductCode, input: ProductInput) {
            return db.transaction(async (tx) => {
                await tx.execute(
                    sql`select pg_advisory_xact_lock(hashtextextended('coin-product-catalog', 0))`,
                );
                const now = new Date();
                const [product] = await tx
                    .select()
                    .from(coinProducts)
                    .where(eq(coinProducts.productCode, productCode))
                    .limit(1);
                const [current] = product
                    ? await tx
                          .select()
                          .from(coinProductVersions)
                          .where(
                              and(
                                  eq(coinProductVersions.productId, product.id),
                                  isNull(coinProductVersions.validUntil),
                              ),
                          )
                          .limit(1)
                    : [];
                if (current && current.validFrom >= now) return 'conflict' as const;
                if (product) {
                    const [overlap] = await tx
                        .select({ id: coinProductVersions.id })
                        .from(coinProductVersions)
                        .where(
                            and(
                                eq(coinProductVersions.productId, product.id),
                                current ? ne(coinProductVersions.id, current.id) : undefined,
                                or(
                                    isNull(coinProductVersions.validUntil),
                                    gt(coinProductVersions.validUntil, now),
                                ),
                            ),
                        )
                        .limit(1);
                    if (overlap) return 'conflict' as const;
                }
                const storeConditions = [
                    ...(input.appleProductId
                        ? [eq(coinProductVersions.appleProductId, input.appleProductId)]
                        : []),
                    ...(input.googleProductId
                        ? [eq(coinProductVersions.googleProductId, input.googleProductId)]
                        : []),
                ];
                if (storeConditions.length) {
                    const [conflict] = await tx
                        .select({ id: coinProductVersions.id })
                        .from(coinProductVersions)
                        .where(
                            and(
                                product ? ne(coinProductVersions.productId, product.id) : undefined,
                                or(...storeConditions),
                                or(
                                    isNull(coinProductVersions.validUntil),
                                    gt(coinProductVersions.validUntil, now),
                                ),
                            ),
                        )
                        .limit(1);
                    if (conflict) return 'conflict' as const;
                }
                const [createdProduct] = product
                    ? [product]
                    : await tx.insert(coinProducts).values({ productCode }).returning();
                if (!createdProduct) throw new Error('Product insert returned no row.');
                if (current) {
                    await tx
                        .update(coinProductVersions)
                        .set({ validUntil: now })
                        .where(eq(coinProductVersions.id, current.id));
                }
                const [version] = await tx
                    .insert(coinProductVersions)
                    .values({
                        productId: createdProduct.id,
                        name: input.name,
                        description: input.description,
                        coinAmount: input.coinAmount,
                        appleProductId: input.appleProductId,
                        googleProductId: input.googleProductId,
                        isActive: input.isActive,
                        displayOrder: input.displayOrder,
                        validFrom: now,
                    })
                    .returning({ id: coinProductVersions.id });
                if (!version) throw new Error('Product version insert returned no row.');
                await tx
                    .update(coinProducts)
                    .set({ updatedAt: now })
                    .where(eq(coinProducts.id, createdProduct.id));
                await tx.insert(adminAuditLogs).values({
                    actorUserId,
                    action: 'coin_product_updated',
                    targetType: 'coin_product',
                    targetId: createdProduct.id,
                    reason: input.reason,
                    details: {
                        productCode,
                        versionId: version.id,
                        previousVersionId: current?.id ?? null,
                    },
                });
                return 'updated' as const;
            });
        },
    };
}

export function createProductAdminService(
    repository: ReturnType<typeof createProductAdminRepository>,
) {
    return {
        async list(limit: number, skip: number) {
            return z.array(productVersionSchema).parse(await repository.list(limit, skip));
        },
        async put(actorUserId: string, code: ProductCode, input: ProductInput) {
            if (input.coinAmount !== initialCoinProductAmounts[code]) {
                throw new HttpError(
                    400,
                    'INVALID_PRODUCT_AMOUNT',
                    'Coin amount must match the product code.',
                );
            }
            if ((await repository.put(actorUserId, code, input)) === 'conflict') {
                throw new HttpError(
                    409,
                    'PRODUCT_CONFLICT',
                    'Store ID or product version conflicts with the catalog.',
                );
            }
        },
    };
}

export const productAdminRoutes: FastifyPluginAsync<{
    service: ReturnType<typeof createProductAdminService>;
}> = async (app, { service }) => {
    app.addHook('onRequest', async (request) => {
        if (!request.userId || request.userRole !== 'admin') {
            throw new HttpError(403, 'ADMIN_REQUIRED', 'Administrator access required.');
        }
    });
    app.get('/admin/coin-products', async (request) => {
        const query = z
            .object({
                limit: z.coerce.number().int().min(1).max(100).default(50),
                skip: z.coerce.number().int().min(0).max(100_000).default(0),
            })
            .strict()
            .parse(request.query);
        return service.list(query.limit, query.skip);
    });
    app.put('/admin/coin-products/:code', async (request, reply) => {
        const { code } = z.object({ code: codeSchema }).parse(request.params);
        const input = productInputSchema.parse(request.body);
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        await service.put(request.userId, code, input);
        return reply.code(204).send();
    });
};
