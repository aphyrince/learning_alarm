import type { FastifyPluginAsync } from 'fastify';
import { assertOwner } from '../plugins/authenticate.js';
import { CoinAccount } from '../schemas/coinAccount.js';
import { CoinTransaction } from '../schemas/coinTransaction.js';
import { Payment } from '../schemas/payment.js';
import { userPageQuery, userQuery } from '../utils/validation.js';

// 결제 검증과 코인 지급·사용 로직이 없어 현재는 조회만 제공한다.
export const coinRoutes: FastifyPluginAsync = async (app) => {
    app.get('/coin-account', async (request, reply) => {
        const { userId } = userQuery.parse(request.query);
        assertOwner(request, userId);
        const account = await CoinAccount.findOne({ userId });
        return (
            account ?? reply.code(404).send({ error: 'Coin account not found' })
        );
    });
    app.get('/coin-transactions', async (request) => {
        const { userId, limit, skip } = userPageQuery.parse(request.query);
        assertOwner(request, userId);
        return CoinTransaction.find({ userId })
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit);
    });
    app.get('/payments', async (request) => {
        const { userId, limit, skip } = userPageQuery.parse(request.query);
        assertOwner(request, userId);
        return Payment.find({ userId })
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit);
    });
};
