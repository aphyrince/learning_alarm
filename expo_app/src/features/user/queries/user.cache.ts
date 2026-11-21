import { queryClient } from '../../../lib/storage/queryClient';
import { parseUser } from '../api/session/schemas';
import { readStoredProfile, removeStoredProfile, writeStoredProfile } from '../api/session/storage';
import type User from '../types/User';
import { userKeys } from './user.keys';

export async function restoreUserCache(userId: string, signal: AbortSignal): Promise<void> {
    if (queryClient.getQueryData(userKeys.current())) return;
    const stored = await readStoredProfile();
    if (stored === null) return;

    const value: unknown = JSON.parse(stored);
    const user = parseUser(value);
    if (user.id !== userId) {
        throw new Error('저장된 사용자 정보가 세션과 일치하지 않습니다.');
    }
    if (!signal.aborted) queryClient.setQueryData(userKeys.current(), user);
}

export async function saveUserCache(user: User): Promise<void> {
    await writeStoredProfile(JSON.stringify(user));
}

export async function clearUserCache(cancelQueries = true): Promise<void> {
    if (cancelQueries) {
        await queryClient.cancelQueries({ queryKey: userKeys.all });
    }
    for (const query of queryClient.getQueryCache().findAll({ queryKey: userKeys.all })) {
        if (cancelQueries) {
            query.reset();
        } else {
            query.setState({ data: undefined, dataUpdatedAt: 0 });
        }
    }
    await removeStoredProfile();
}
