import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useUser } from '@/features/user/hooks/useUser';
import { loadRecords, useRecordStore } from '../records';
import { recordSyncQueryOptions } from '../queries/question.queries';

// 기기에 저장된 풀이 기록을 읽는다. 서버에는 요청하지 않는다.
export function useQuestionRecords() {
    const userId = useUser().data?.id ?? '';
    const records = useRecordStore((state) => state.recordsByUser[userId]);

    useEffect(() => {
        if (userId) loadRecords(userId).catch(console.error);
    }, [userId]);

    return { userId, records, isLoaded: !userId || records !== undefined };
}

// 서버에만 있는 풀이 기록을 받아 기기에 채운다.
export function useRecordSync() {
    const userId = useUser().data?.id ?? '';
    return useQuery({ ...recordSyncQueryOptions(userId), enabled: userId !== '' });
}
