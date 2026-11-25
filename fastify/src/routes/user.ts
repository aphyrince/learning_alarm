import type { FastifyPluginAsync } from 'fastify';
import { assertOwner } from '../plugins/authenticate.js';
import { CoinAccount } from '../schemas/coinAccount.js';
import { CoinTransaction } from '../schemas/coinTransaction.js';
import { Password } from '../schemas/password.js';
import { Payment } from '../schemas/payment.js';
import { Session } from '../schemas/session.js';
import { User } from '../schemas/user.js';
import { params } from '../utils/validation.js';

export const userRoutes: FastifyPluginAsync = async (app) => {
    app.get('/users/:id', async (request, reply) => {
        const { id: userId } = params.parse(request.params);
        // 본인 정보만 조회할 수 있다.
        assertOwner(request, userId);
        const user = await User.findById(userId);
        return user ?? reply.code(404).send({ error: 'User not found' });
    });

    app.delete('/users/:id', async (request, reply) => {
        const { id: userId } = params.parse(request.params);
        assertOwner(request, userId);

        // 먼저 계정을 잠가 새로운 거래가 기록 보관 중에 추가되지 않도록 한다.
        const account = await CoinAccount.findOneAndUpdate(
            { userId },
            { $set: { deleting: true } },
            { returnDocument: 'after' },
        );
        if (account && account.entries.length > 0) {
            await CoinTransaction.bulkWrite(
                account.entries.map((entry) => ({
                    updateOne: {
                        filter: { _id: entry._id },
                        update: {
                            $setOnInsert: {
                                userId,
                                amount: entry.amount,
                                type: entry.type,
                                description: entry.description,
                                createdAt: entry.createdAt,
                            },
                        },
                        upsert: true,
                    },
                })),
            );
            const payments = account.entries.flatMap((entry) =>
                entry.payment
                    ? [
                          {
                              updateOne: {
                                  filter: { _id: entry.payment._id },
                                  update: {
                                      $setOnInsert: {
                                          userId,
                                          productId: entry.payment.productId,
                                          amount: entry.payment.amount,
                                          status: entry.payment.status,
                                          transactionId: entry.payment.transactionId,
                                          createdAt: entry.createdAt,
                                      },
                                  },
                                  upsert: true,
                              },
                          },
                      ]
                    : [],
            );
            if (payments.length > 0) await Payment.bulkWrite(payments);
        }
        await CoinAccount.deleteOne({ userId, deleting: true });
        await Password.deleteOne({ userId });
        await User.deleteOne({ _id: userId });
        await Session.deleteMany({ userId });
        return reply.code(204).send();
    });
};
