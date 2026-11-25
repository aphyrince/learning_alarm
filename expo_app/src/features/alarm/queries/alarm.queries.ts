import { queryOptions } from '@tanstack/react-query';
import { getAlarmHistory } from '../api/history';
import { freshQuery } from '@/lib/storage/freshQuery';
import { alarmKeys } from './alarm.keys';

export const alarmHistoryQueryOptions = (userId: string) =>
    queryOptions({
        queryKey: alarmKeys.history(userId),
        queryFn: () => getAlarmHistory(),
        ...freshQuery,
    });
