import type { FastifyPluginAsync } from 'fastify';
import { assertOwner } from '../plugins/authenticate.js';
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
};
