import { HttpError } from '../../lib/http-error.js';
import type { AlarmRepository } from './repository.js';
import type { AlarmInput, AlarmUpdate } from './schemas.js';

export function createAlarmService(
    repository: AlarmRepository,
    now: () => Date = () => new Date(),
) {
    return {
        list(userId: string, limit: number, skip: number) {
            return repository.list(userId, limit, skip);
        },

        async getById(userId: string, alarmId: string) {
            const alarm = await repository.getById(userId, alarmId);
            if (!alarm) throw new HttpError(404, 'ALARM_NOT_FOUND', 'Alarm not found.');
            return alarm;
        },

        create(userId: string, input: AlarmInput) {
            return repository.create(userId, input);
        },

        async update(userId: string, alarmId: string, input: AlarmUpdate) {
            const result = await repository.update(userId, alarmId, input);
            if (result.status === 'not_found') {
                throw new HttpError(404, 'ALARM_NOT_FOUND', 'Alarm not found.');
            }
            if (result.status === 'conflict') {
                throw new HttpError(
                    409,
                    'ALARM_REVISION_CONFLICT',
                    'Alarm was changed by another request.',
                );
            }
            return result.alarm;
        },

        async delete(userId: string, alarmId: string): Promise<void> {
            const deleted = await repository.softDelete(userId, alarmId, now());
            if (!deleted) throw new HttpError(404, 'ALARM_NOT_FOUND', 'Alarm not found.');
        },
    };
}

export type AlarmService = ReturnType<typeof createAlarmService>;
