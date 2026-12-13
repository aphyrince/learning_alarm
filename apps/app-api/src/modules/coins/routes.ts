import type { FastifyPluginAsync } from 'fastify';
import { HttpError } from '../../lib/http-error.js';
import type { CoinService } from './service.js';
import {
    coinAccountResponseSchema,
    coinHistoryQuerySchema,
    coinMutationResponseSchema,
    coinProductResponseSchema,
    coinTransactionResponseSchema,
    coinUserQuerySchema,
    createPaymentBodySchema,
    paymentResponseSchema,
    purchaseResponseSchema,
    spendCoinsBodySchema,
} from './schemas.js';

interface CoinRouteOptions {
    service: CoinService;
}

export const coinRoutes: FastifyPluginAsync<CoinRouteOptions> = async (app, { service }) => {
    app.get('/coin-products', async (request) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        return service
            .getProducts(request.userId)
            .map((product) => coinProductResponseSchema.parse(product));
    });

    app.get('/coin-account', async (request) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const query = coinUserQuerySchema.parse(request.query);
        if (query.userId !== undefined && query.userId !== request.userId) {
            throw new HttpError(404, 'COIN_ACCOUNT_NOT_FOUND', 'Coin account not found.');
        }
        return coinAccountResponseSchema.parse(await service.getAccount(request.userId));
    });

    app.get('/coin-transactions', async (request) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const query = coinHistoryQuerySchema.parse(request.query);
        if (query.userId !== undefined && query.userId !== request.userId) {
            throw new HttpError(404, 'COIN_HISTORY_NOT_FOUND', 'Coin history not found.');
        }
        return (await service.listTransactions(request.userId, query.limit, query.skip)).map(
            (transaction) => coinTransactionResponseSchema.parse(transaction),
        );
    });

    app.post('/coin-transactions', async (request, reply) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const body = spendCoinsBodySchema.parse(request.body);
        const result = await service.spend(request.userId, body);
        return reply
            .code(result.status === 'created' ? 201 : 200)
            .send(coinMutationResponseSchema.parse(result));
    });

    app.get('/payments', async (request) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const query = coinHistoryQuerySchema.parse(request.query);
        if (query.userId !== undefined && query.userId !== request.userId) {
            throw new HttpError(404, 'PAYMENT_NOT_FOUND', 'Payment history not found.');
        }
        return (await service.listPayments(request.userId, query.limit, query.skip)).map(
            (payment) => paymentResponseSchema.parse(payment),
        );
    });

    app.post('/payments', async (request) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        return purchaseResponseSchema.parse(
            await service.createPayment(
                request.userId,
                createPaymentBodySchema.parse(request.body),
            ),
        );
    });
};
