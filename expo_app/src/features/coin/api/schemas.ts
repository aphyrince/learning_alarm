import { z } from 'zod';
import type CoinAccount from '../types/CoinAccount';
import type CoinTransaction from '../types/CoinTransaction';
import type Payment from '../types/Payment';

const date = z.coerce.date().refine((value) => !Number.isNaN(value.getTime()));

export const coinAccountSchema = z.object({
    userId: z.string(),
    balance: z.number().int().min(0),
});

export const coinProductSchema = z.object({
    productId: z.string().min(1),
    coins: z.number().int().positive(),
    price: z.number().int().nonnegative(),
});

export const coinTransactionSchema = z.object({
    id: z.string(),
    userId: z.string(),
    amount: z.number().int(),
    type: z.string(),
    description: z.string(),
    createdAt: date,
});

export const paymentSchema = z.object({
    id: z.string(),
    userId: z.string(),
    productId: z.string(),
    amount: z.number().int(),
    status: z.string(),
    transactionId: z.string(),
    createdAt: date,
});

export const purchaseResultSchema = z.object({
    balance: z.number().int().min(0),
    transaction: coinTransactionSchema,
    payment: paymentSchema,
});

export type CoinProduct = z.infer<typeof coinProductSchema>;
export type PurchaseResult = z.infer<typeof purchaseResultSchema>;

function parse<T>(schema: z.ZodType<T>, value: unknown, message: string): T {
    const result = schema.safeParse(value);
    if (!result.success) throw new Error(message);
    return result.data;
}

export const parseCoinAccount = (value: unknown): CoinAccount =>
    parse(coinAccountSchema, value, '유효하지 않은 코인 계정 응답입니다.');
export const parseCoinProducts = (value: unknown): CoinProduct[] =>
    parse(z.array(coinProductSchema), value, '유효하지 않은 상품 목록 응답입니다.');
export const parseTransactions = (value: unknown): CoinTransaction[] =>
    parse(z.array(coinTransactionSchema), value, '유효하지 않은 코인 내역 응답입니다.');
export const parsePayments = (value: unknown): Payment[] =>
    parse(z.array(paymentSchema), value, '유효하지 않은 결제 내역 응답입니다.');
export const parsePurchaseResult = (value: unknown): PurchaseResult =>
    parse(purchaseResultSchema, value, '유효하지 않은 결제 응답입니다.');
