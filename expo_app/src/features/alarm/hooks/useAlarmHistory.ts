import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useUser } from '@/features/user/hooks/useUser';
import { createAlarmHistory } from '../api/history';
import { alarmKeys } from '../queries/alarm.keys';
import { alarmHistoryQueryOptions } from '../queries/alarm.queries';

// 서버에 저장되는 알람 기록(History)을 조회하고 추가한다.
export function useAlarmHistory() {
    const queryClient = useQueryClient();
    const userId = useUser().data?.id ?? '';

    const history = useQuery({ ...alarmHistoryQueryOptions(userId), enabled: userId !== '' });

    const create = useMutation({
        mutationKey: alarmKeys.createHistory(),
        mutationFn: createAlarmHistory,
        networkMode: 'always',
        retry: false,
        gcTime: 0,
        onSuccess: () => queryClient.invalidateQueries({ queryKey: alarmKeys.history(userId) }),
    });

    return { history, create };
}
