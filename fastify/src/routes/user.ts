import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { User } from '../schemas/user.js';
import { params, text } from '../utils/validation.js';

const userBody = z.object({ name: text, email: z.email().optional() }).strict();

export const userRoutes: FastifyPluginAsync = async (app) => {
    app.post('/users', async (request, reply) => {
        const { name, email } = userBody.parse(request.body);
        const user = await User.create({
            name,
            ...(email === undefined ? {} : { email }),
        });
        return reply.code(201).send(user);
    });
    app.get('/users/:id', async (request, reply) => {
        const { id: userId } = params.parse(request.params);
        const user = await User.findById(userId);
        return user ?? reply.code(404).send({ error: 'User not found' });
    });
};
