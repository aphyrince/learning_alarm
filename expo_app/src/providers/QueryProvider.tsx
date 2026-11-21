import { queryClient } from '@/lib/storage/queryClient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { PropsWithChildren } from 'react';

const persister = createAsyncStoragePersister({
    storage: AsyncStorage,
    key: 'LEARNING_ALARM_QUERY_CACHE',
    throttleTime: 1000,
});

export default function QueryProvider({ children }: PropsWithChildren) {
    return (
        <PersistQueryClientProvider
            client={queryClient}
            persistOptions={{
                persister,
                maxAge: Infinity,
            }}
        >
            {children}
        </PersistQueryClientProvider>
    );
}
