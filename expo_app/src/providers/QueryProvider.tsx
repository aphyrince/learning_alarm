import { queryClient } from '@/lib/storage/queryClient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { defaultShouldDehydrateMutation, defaultShouldDehydrateQuery } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { PropsWithChildren } from 'react';
import { userKeys } from '@/features/user/queries/user.keys';

const cacheKey = 'LEARNING_ALARM_QUERY_CACHE';
const asyncStoragePersister = createAsyncStoragePersister({
    storage: AsyncStorage,
    key: cacheKey,
    throttleTime: 1000,
});

const isUserQuery = (query: { queryKey: readonly unknown[] }) =>
    query.queryKey[0] === userKeys.all[0];
const isUserMutation = (mutation: { mutationKey?: readonly unknown[] }) =>
    mutation.mutationKey?.[0] === userKeys.all[0];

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
