import { queryOptions } from '@tanstack/react-query';
import { getNotice, getNotices } from '../api/notice';
import { freshQuery } from '@/lib/storage/freshQuery';
import { noticeKeys } from './notice.keys';

export const noticesQueryOptions = () =>
    queryOptions({
        queryKey: noticeKeys.list(),
        queryFn: () => getNotices(),
        ...freshQuery,
    });

export const noticeQueryOptions = (id: string) =>
    queryOptions({
        queryKey: noticeKeys.detail(id),
        queryFn: () => getNotice(id),
        ...freshQuery,
    });
