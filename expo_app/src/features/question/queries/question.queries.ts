import { queryOptions } from '@tanstack/react-query';
import { cachedQuery, freshness } from '@/lib/storage/freshQuery';
import { syncRecords } from '../syncRecords';
import { attemptKeys } from './question.keys';

// 결과는 기기 저장소에 쌓이므로 쿼리에는 마지막으로 맞춘 시각만 남긴다.
export const recordSyncQueryOptions = (userId: string) =>
    queryOptions({
        queryKey: attemptKeys.list(userId),
        queryFn: async () => {
            await syncRecords(userId);
            return Date.now();
        },
        ...cachedQuery(freshness.attempts),
    });
