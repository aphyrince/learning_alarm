import { randomUUID } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import mongoose from 'mongoose';
import { z } from 'zod';
import { assertOwner } from '../plugins/authenticate.js';
import { CoinAccount } from '../schemas/coinAccount.js';
import { CoinTransaction } from '../schemas/coinTransaction.js';
import { Payment } from '../schemas/payment.js';
import { userPageQuery, userQuery } from '../utils/validation.js';

const products = {
    coin_50: { coins: 50, price: 600 },
    coin_100: { coins: 100, price: 1100 },
} as const;
const requestId = z.uuid().transform((value) => value.toLowerCase());
const purchaseBody = z
    .object({
        requestId,
        productId: z.enum(['coin_50', 'coin_100']),
    })
    .strict();
const spendBody = z
    .object({
        requestId,
        amount: z.number().int().min(1).max(1000000),
        description: z.string().trim().min(1).max(200),
    })
    .strict();
const maxBalance = 1000000000;

export const coinRoutes: FastifyPluginAsync = async (app) => {
    app.get('/coin-products', async () =>
        Object.entries(products).map(([productId, product]) => ({ productId, ...product })),
    );

    app.get('/coin-account', async (request, reply) => {
        const { userId } = userQuery.parse(request.query);
        assertOwner(request, userId);
        const account = await CoinAccount.findOne({ userId, deleting: { $ne: true } });
        return account ?? reply.code(404).send({ error: 'Coin account not found' });
    });

    app.get('/coin-transactions', async (request) => {
        const { userId, limit, skip } = userPageQuery.parse(request.query);
        assertOwner(request, userId);
        const [account, legacy] = await Promise.all([
            CoinAccount.findOne({ userId, deleting: { $ne: true } }),
            CoinTransaction.find({ userId })
                .sort({ createdAt: -1, _id: -1 })
                .limit(skip + limit),
        ]);
        const entries = (account?.entries ?? []).map((entry) => ({
            id: String(entry._id),
            userId,
            amount: entry.amount,
            type: entry.type,
            description: entry.description,
            createdAt: entry.createdAt,
        }));
        return [
            ...legacy.map((doc) => ({
                id: String(doc._id),
                userId: String(doc.userId),
                amount: doc.amount,
                type: doc.type,
                description: doc.description,
                createdAt: doc.createdAt,
            })),
            ...entries,
        ]
            .sort(compareHistory)
            .slice(skip, skip + limit);
    });

    app.get('/payments', async (request) => {
        const { userId, limit, skip } = userPageQuery.parse(request.query);
        assertOwner(request, userId);
        const [account, legacy] = await Promise.all([
            CoinAccount.findOne({ userId, deleting: { $ne: true } }),
            Payment.find({ userId })
                .sort({ createdAt: -1, _id: -1 })
                .limit(skip + limit),
        ]);
        const entries = (account?.entries ?? []).flatMap((entry) =>
            entry.payment
                ? [
                      {
                          id: String(entry.payment._id),
                          userId,
                          productId: entry.payment.productId,
                          amount: entry.payment.amount,
                          status: entry.payment.status,
                          transactionId: entry.payment.transactionId,
                          createdAt: entry.createdAt,
                      },
                  ]
                : [],
        );
        return [
            ...legacy.map((doc) => ({
                id: String(doc._id),
                userId: String(doc.userId),
                productId: doc.productId,
                amount: doc.amount,
                status: doc.status,
                transactionId: doc.transactionId,
                createdAt: doc.createdAt,
            })),
            ...entries,
        ]
            .sort(compareHistory)
            .slice(skip, skip + limit);
    });

    app.post('/payments', async (request, reply) => {
        if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
            return reply.code(403).send({ error: 'Test payments are disabled' });
        }
        const body = purchaseBody.parse(request.body);
        const product = products[body.productId];
        const result = await applyEntry(request.userId, {
            requestId: body.requestId,
            amount: product.coins,
            type: '충전',
            description: `코인 ${product.coins}개 충전`,
            payment: {
                _id: new mongoose.Types.ObjectId(),
                productId: body.productId,
                amount: product.price,
                status: '완료',
                transactionId: `test-${randomUUID()}`,
            },
        });
        return reply.code(result.created ? 201 : 200).send(result.body);
    });

    app.post('/coin-transactions', async (request, reply) => {
        const body = spendBody.parse(request.body);
        const result = await applyEntry(request.userId, {
            requestId: body.requestId,
            amount: -body.amount,
            type: '사용',
            description: body.description,
        });
        return reply.code(result.created ? 201 : 200).send(result.body);
    });
};

function compareHistory(a: { createdAt: Date; id: string }, b: { createdAt: Date; id: string }) {
    return b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id);
}

type NewEntry = {
    requestId: string;
    amount: number;
    type: '충전' | '사용';
    description: string;
    payment?: {
        _id: mongoose.Types.ObjectId;
        productId: string;
        amount: number;
        status: string;
        transactionId: string;
    };
};

async function applyEntry(userId: string, entry: NewEntry) {
    const change = entry.amount;
    const newEntry = {
        ...entry,
        _id: new mongoose.Types.ObjectId(),
        createdAt: new Date(),
    };
    // 잔액, 기록, 멱등성 키를 하나의 문서에서 함께 변경한다.
    const account = await CoinAccount.findOneAndUpdate(
        {
            userId,
            deleting: { $ne: true },
            'entries.requestId': { $ne: entry.requestId },
            balance: {
                $gte: Math.max(0, -change),
                $lte: change > 0 ? maxBalance - change : Number.MAX_SAFE_INTEGER,
            },
        },
        [
            {
                $set: {
                    entries: {
                        $concatArrays: [
                            { $ifNull: ['$entries', []] },
                            [
                                {
                                    $mergeObjects: [
                                        { $literal: newEntry },
                                        { balanceAfter: { $add: ['$balance', change] } },
                                    ],
                                },
                            ],
                        ],
                    },
                    balance: { $add: ['$balance', change] },
                },
            },
        ],
        { returnDocument: 'after', updatePipeline: true },
    );
    const current = account ?? (await CoinAccount.findOne({ userId, deleting: { $ne: true } }));
    if (!current) throw Object.assign(new Error('Coin account not found'), { statusCode: 404 });
    const saved = current.entries.find((item) => item.requestId === entry.requestId);
    if (!saved) {
        throw Object.assign(
            new Error(change < 0 ? 'Insufficient balance' : 'Balance limit exceeded'),
            { statusCode: 409 },
        );
    }
    if (
        saved.amount !== entry.amount ||
        saved.type !== entry.type ||
        saved.description !== entry.description ||
        saved.payment?.productId !== entry.payment?.productId
    ) {
        throw Object.assign(new Error('Request ID already used'), { statusCode: 409 });
    }
    return {
        created: Boolean(account),
        body: {
            balance: saved.balanceAfter,
            transaction: {
                id: String(saved._id),
                userId,
                amount: saved.amount,
                type: saved.type,
                description: saved.description,
                createdAt: saved.createdAt,
            },
            ...(saved.payment
                ? {
                      payment: {
                          id: String(saved.payment._id),
                          userId,
                          productId: saved.payment.productId,
                          amount: saved.payment.amount,
                          status: saved.payment.status,
                          transactionId: saved.payment.transactionId,
                          createdAt: saved.createdAt,
                      },
                  }
                : {}),
        },
    };
}
