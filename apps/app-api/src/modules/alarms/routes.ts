import type { FastifyPluginAsync } from 'fastify';
import { HttpError } from '../../lib/http-error.js';
import type { AlarmService } from './service.js';
import {
    alarmIdParamsSchema,
    alarmResponseSchema,
    createAlarmBodySchema,
    listAlarmsQuerySchema,
    updateAlarmBodySchema,
} from './schemas.js';

interface AlarmRouteOptions {
    service: AlarmService;
}

export const alarmRoutes: FastifyPluginAsync<AlarmRouteOptions> = async (app, { service }) => {
    app.get('/alarms', async (request) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const query = listAlarmsQuerySchema.parse(request.query);
        if (query.userId !== undefined && query.userId !== request.userId) {
            throw new HttpError(404, 'ALARM_NOT_FOUND', 'Alarm not found.');
        }
        return (await service.list(request.userId, query.limit, query.skip)).map((alarm) =>
            alarmResponseSchema.parse(alarm),
        );
    });

    app.post('/alarms', async (request, reply) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const body = createAlarmBodySchema.parse(request.body);
        const alarm = alarmResponseSchema.parse(await service.create(request.userId, body));
        return reply.code(201).send(alarm);
    });

    app.get('/alarms/:id', async (request) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const { id } = alarmIdParamsSchema.parse(request.params);
        return alarmResponseSchema.parse(await service.getById(request.userId, id));
    });

    app.patch('/alarms/:id', async (request) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const { id } = alarmIdParamsSchema.parse(request.params);
        const body = updateAlarmBodySchema.parse(request.body);
        return alarmResponseSchema.parse(await service.update(request.userId, id, body));
    });

    app.delete('/alarms/:id', async (request, reply) => {
        if (!request.userId)
            throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Authentication required.');
        const { id } = alarmIdParamsSchema.parse(request.params);
        await service.delete(request.userId, id);
        return reply.code(204).send();
    });
};
