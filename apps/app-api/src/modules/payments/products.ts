import { and, asc, eq, gt, isNull, lte, or } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { AppDatabase } from '../../db/client.js';
import { coinProducts, coinProductVersions } from '../../db/schema/payment-operations.js';
import { HttpError } from '../../lib/http-error.js';

export const initialCoinProductAmounts: Readonly<Record<string, number>> = {
    coin_100: 100,
    coin_500: 500,
    coin_1000: 1000,
};

export const storeProductSchema = z.object({
    productId: z.string().min(1),
    name: z.string().min(1),
    description: z.string(),
    coins: z.number().int().positive(),
    appleProductId: z.string().nullable(),
    googleProductId: z.string().nullable(),
    displayOrder: z.number().int(),
});

export function createProductRepository(db: AppDatabase) {
    return {
        list() {
            const now = new Date();
            return db
                .select({
                    productId: coinProducts.productCode,
                    name: coinProductVersions.name,
                    description: coinProductVersions.description,
                    coins: coinProductVersions.coinAmount,
                    appleProductId: coinProductVersions.appleProductId,
                    googleProductId: coinProductVersions.googleProductId,
                    displayOrder: coinProductVersions.displayOrder,
                })
                .from(coinProductVersions)
                .innerJoin(coinProducts, eq(coinProducts.id, coinProductVersions.productId))
                .where(
                    and(
                        eq(coinProductVersions.isActive, true),
                        or(
                            isNull(coinProductVersions.validUntil),
                            gt(coinProductVersions.validUntil, now),
                        ),
                        lte(coinProductVersions.validFrom, now),
                    ),
                )
                .orderBy(asc(coinProductVersions.displayOrder), asc(coinProducts.productCode));
        },
    };
}

export function createProductService(
    repository: Pick<ReturnType<typeof createProductRepository>, 'list'>,
    enabled: boolean,
) {
    return {
        async list() {
            if (!enabled)
                throw new HttpError(
                    503,
                    'PAYMENT_PROVIDER_UNAVAILABLE',
                    'Payments are unavailable.',
                );
            return z.array(storeProductSchema).parse(await repository.list());
        },
    };
}

export const productRoutes: FastifyPluginAsync<{
    service: ReturnType<typeof createProductService>;
}> = async (app, { service }) => {
    app.get('/store-coin-products', async () => service.list());
};
