import { z } from 'zod';
import { dateSchema, parseWith } from '@/lib/api/schema';
import type CoinAccount from '../types/CoinAccount';
import type CoinTransaction from '../types/CoinTransaction';
import type Payment from '../types/Payment';

const coinAccountSchema = z.object({
    userId: z.string(),
    balance: z.number().int().min(0),
});

const coinProductSchema = z.object({
    productId: z.string().min(1),
    coins: z.number().int().positive(),
    price: z.number().int().nonnegative(),
    purchaseMode: z.enum(['mock', 'disabled']),
});

const coinTransactionSchema = z.object({
    id: z.string(),
    userId: z.string(),
    amount: z.number().int(),
    type: z.string(),
    description: z.string(),
    createdAt: dateSchema,
});

const paymentSchema = z.object({
    id: z.string(),
    userId: z.string(),
    productId: z.string(),
    amount: z.number().int().nullable(),
    status: z.string(),
    transactionId: z.string(),
    createdAt: dateSchema,
});

const purchaseResultSchema = z.object({
    balance: z.number().int().min(0),
    transaction: coinTransactionSchema,
    payment: paymentSchema,
});

export type CoinProduct = z.infer<typeof coinProductSchema>;
export type PurchaseResult = z.infer<typeof purchaseResultSchema>;

export const parseCoinAccount = parseWith<CoinAccount>(
    coinAccountSchema,
    '유효하지 않은 코인 계정 응답입니다.',
);
export const parseCoinProducts = parseWith(
    z.array(coinProductSchema),
    '유효하지 않은 상품 목록 응답입니다.',
);
export const parseTransactions = parseWith<CoinTransaction[]>(
    z.array(coinTransactionSchema),
    '유효하지 않은 코인 내역 응답입니다.',
);
export const parsePayments = parseWith<Payment[]>(
    z.array(paymentSchema),
    '유효하지 않은 결제 내역 응답입니다.',
);
export const parsePurchaseResult = parseWith(
    purchaseResultSchema,
    '유효하지 않은 결제 응답입니다.',
);

const spendResultSchema = z.object({
    balance: z.number().int().min(0),
    transaction: coinTransactionSchema,
});

export type SpendResult = z.infer<typeof spendResultSchema>;
export const parseSpendResult = parseWith(spendResultSchema, '유효하지 않은 코인 사용 응답입니다.');
