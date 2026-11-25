import { queryOptions } from '@tanstack/react-query';
import { getAlarmHistory } from '../api/history';
import { alarmKeys } from './alarm.keys';

export const alarmHistoryQueryOptions = (userId: string) =>
    queryOptions({
        queryKey: alarmKeys.history(userId),
        queryFn: () => getAlarmHistory(),
        staleTime: 0,
        refetchOnMount: 'always',
        retry: false,
    });
