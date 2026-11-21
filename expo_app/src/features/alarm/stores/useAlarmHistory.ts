import { useQuery } from '@tanstack/react-query';

export function useAlarmHistory() {
    return useQuery({
        queryKey: ['alarmHistory'],
        queryFn: () => {},
    });
}
