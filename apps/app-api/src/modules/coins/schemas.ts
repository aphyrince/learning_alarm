import { z } from 'zod';

export const coinUserQuerySchema = z
    .object({
        userId: z.uuid().optional(),
    })
    .strict();

export const coinHistoryQuerySchema = z
    .object({
        userId: z.uuid().optional(),
        limit: z.coerce.number().int().min(1).max(100).default(50),
        skip: z.coerce.number().int().min(0).max(100_000).default(0),
    })
    .strict();

export const spendCoinsBodySchema = z
    .object({
        requestId: z.uuid(),
        amount: z.number().int().positive(),
        description: z.enum(['알람 문제 오답', '알람 문제 포기']),
    })
    .strict();

export const createPaymentBodySchema = z
    .object({
        requestId: z.uuid(),
        productId: z.enum(['coin_50', 'coin_100']),
    })
    .strict();

export const coinAccountResponseSchema = z.object({
    userId: z.uuid(),
    balance: z.number().int().nonnegative(),
});

export const coinTransactionResponseSchema = z.object({
    id: z.uuid(),
    userId: z.uuid(),
    amount: z.number().int(),
    type: z.enum(['charge', 'spend', 'reward', 'refund', 'adjustment']),
    description: z.string(),
    createdAt: z.date(),
});

export const coinMutationResponseSchema = z.object({
    balance: z.number().int().nonnegative(),
    transaction: coinTransactionResponseSchema,
});

export const coinProductResponseSchema = z.object({
    productId: z.enum(['coin_50', 'coin_100']),
    coins: z.number().int().positive(),
    price: z.number().int().nonnegative(),
    purchaseMode: z.enum(['mock', 'disabled']),
});

export const paymentResponseSchema = z.object({
    id: z.uuid(),
    userId: z.uuid(),
    productId: z.string(),
    amount: z.number().int().nonnegative().nullable(),
    status: z.enum(['pending', 'succeeded', 'failed', 'refunded']),
    transactionId: z.string(),
    createdAt: z.date(),
});

export const purchaseResponseSchema = z.object({
    balance: z.number().int().nonnegative(),
    transaction: coinTransactionResponseSchema,
    payment: paymentResponseSchema,
});

export type SpendCoinsInput = z.infer<typeof spendCoinsBodySchema>;
export type CoinTransactionResponse = z.infer<typeof coinTransactionResponseSchema>;
