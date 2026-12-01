import { HttpError } from '../../lib/http-error.js';
import type { UserRepository } from './repository.js';

export function createUserService(repository: UserRepository, now: () => Date = () => new Date()) {
    return {
        async getById(userId: string) {
            const user = await repository.getById(userId);
            if (!user) throw new HttpError(404, 'USER_NOT_FOUND', 'User not found.');
            return user;
        },

        async deleteAccount(userId: string): Promise<void> {
            const deleted = await repository.anonymize(userId, now());
            if (!deleted) throw new HttpError(404, 'USER_NOT_FOUND', 'User not found.');
        },
    };
}

export type UserService = ReturnType<typeof createUserService>;
