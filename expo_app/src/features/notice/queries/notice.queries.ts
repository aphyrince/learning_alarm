import { queryOptions } from '@tanstack/react-query';
import { getNotice, getNotices } from '../api/notice';
import { noticeKeys } from './notice.keys';

export const noticesQueryOptions = () =>
    queryOptions({
        queryKey: noticeKeys.list(),
        queryFn: () => getNotices(),
        staleTime: 0,
        refetchOnMount: 'always',
        retry: false,
    });

export const noticeQueryOptions = (id: string) =>
    queryOptions({
        queryKey: noticeKeys.detail(id),
        queryFn: () => getNotice(id),
        staleTime: 0,
        refetchOnMount: 'always',
        retry: false,
    });
