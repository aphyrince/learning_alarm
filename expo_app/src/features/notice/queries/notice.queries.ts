import { queryOptions } from '@tanstack/react-query';
import { getNotice, getNotices } from '../api/notice';
import { parseNotice, parseNotices } from '../api/schemas';
import { cachedQuery, freshness } from '@/lib/storage/freshQuery';
import { noticeKeys } from './notice.keys';

// 저장소에서 복원된 캐시는 Date가 ISO 문자열로 바뀌어 있으므로, 읽을 때 다시 Date로 변환한다.
export const noticesQueryOptions = () =>
    queryOptions({
        queryKey: noticeKeys.list(),
        queryFn: () => getNotices(),
        select: parseNotices,
        ...cachedQuery(freshness.notices),
    });

export const noticeQueryOptions = (id: string) =>
    queryOptions({
        queryKey: noticeKeys.detail(id),
        queryFn: () => getNotice(id),
        select: parseNotice,
        ...cachedQuery(freshness.notices),
    });
