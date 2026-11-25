import { useQuery } from '@tanstack/react-query';
import { noticeQueryOptions, noticesQueryOptions } from '../queries/notice.queries';

export function useNotices() {
    return useQuery(noticesQueryOptions());
}

export function useNotice(id: string) {
    return useQuery({ ...noticeQueryOptions(id), enabled: id !== '' });
}
