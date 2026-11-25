import { queryClient } from '@/lib/storage/queryClient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { defaultShouldDehydrateMutation, defaultShouldDehydrateQuery } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { PropsWithChildren } from 'react';
import { userKeys } from '@/features/user/queries/user.keys';
import { coinKeys } from '@/features/coin/queries/coin.keys';
import { alarmKeys } from '@/features/alarm/queries/alarm.keys';
import { attemptKeys } from '@/features/question/queries/question.keys';

const cacheKey = 'LEARNING_ALARM_QUERY_CACHE';
const asyncStoragePersister = createAsyncStoragePersister({
    storage: AsyncStorage,
    key: cacheKey,
    throttleTime: 1000,
});

// 사용자 정보, 코인, 알람 기록, 풀이 기록은 암호화되지 않은 AsyncStorage에 저장하지 않는다.
const sensitiveRoots: unknown[] = [
    userKeys.all[0],
    coinKeys.all[0],
    alarmKeys.all[0],
    attemptKeys.all[0],
];
const isUserQuery = (query: { queryKey: readonly unknown[] }) =>
    sensitiveRoots.includes(query.queryKey[0]);
const isUserMutation = (mutation: { mutationKey?: readonly unknown[] }) =>
    sensitiveRoots.includes(mutation.mutationKey?.[0]);

const persister = {
    ...asyncStoragePersister,
    async restoreClient() {
        const persisted = await asyncStoragePersister.restoreClient();
        if (!persisted) return persisted;
        const sanitized = {
            ...persisted,
            clientState: {
                ...persisted.clientState,
                queries: persisted.clientState.queries.filter((query) => !isUserQuery(query)),
                mutations: persisted.clientState.mutations.filter((mutation) => !isUserMutation(mutation)),
            },
        };
        if (
            sanitized.clientState.queries.length !== persisted.clientState.queries.length ||
            sanitized.clientState.mutations.length !== persisted.clientState.mutations.length
        ) {
            await AsyncStorage.setItem(cacheKey, JSON.stringify(sanitized));
        }
        return sanitized;
    },
};

export default function QueryProvider({ children }: PropsWithChildren) {
    return (
        <PersistQueryClientProvider
            client={queryClient}
            persistOptions={{
                persister,
                maxAge: Infinity,
                dehydrateOptions: {
                    shouldDehydrateQuery: (query) =>
                        !isUserQuery(query) && defaultShouldDehydrateQuery(query),
                    shouldDehydrateMutation: (mutation) =>
                        !isUserMutation(mutation.options) && defaultShouldDehydrateMutation(mutation),
                },
            }}
        >
            {children}
        </PersistQueryClientProvider>
    );
}
