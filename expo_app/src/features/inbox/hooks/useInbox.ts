import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { coinTransactionsQueryOptions } from '@/features/coin/queries/coin.queries';
import { noticesQueryOptions } from '@/features/notice/queries/notice.queries';
import { useUser } from '@/features/user/hooks/useUser';
import { getMessages, parseMessages } from '../api/messages';
import { inboxKeys } from '../queries/inbox.keys';
import { useInboxStore } from './useInboxStore';

export type InboxKind = 'coin_spent' | 'coin_received' | 'notice' | 'message';

export interface InboxItem {
    id: string;
    kind: InboxKind;
    title: string;
    body: string;
    amount?: number;
    createdAt: Date;
}

// 메시지는 운영자가 가끔 보내므로 알림함을 열 때만 다시 확인한다.
const MESSAGE_STALE_MS = 60 * 1000;

// 코인 사용·획득 내역, 공지사항, 개별 메시지를 한곳에 모은 알림함.
export function useInbox() {
    const userId = useUser().data?.id ?? '';
    const enabled = userId !== '';
    const transactions = useQuery({ ...coinTransactionsQueryOptions(userId), enabled });
    const notices = useQuery({ ...noticesQueryOptions(), enabled });
    const messages = useQuery({
        queryKey: inboxKeys.messages(userId),
        queryFn: () => getMessages(),
        select: parseMessages,
        enabled,
        staleTime: MESSAGE_STALE_MS,
        retry: false,
    });
    const lastReadAt = useInboxStore((state) => state.lastReadAtByUser[userId] ?? 0);

    const items = useMemo(() => {
        const list: InboxItem[] = [
            ...(transactions.data ?? []).map(
                (item): InboxItem => ({
                    id: `coin:${item.id}`,
                    kind: item.amount < 0 ? 'coin_spent' : 'coin_received',
                    title: item.description,
                    body: '',
                    amount: item.amount,
                    createdAt: item.createdAt,
                }),
            ),
            ...(notices.data ?? []).map(
                (item): InboxItem => ({
                    id: `notice:${item.id}`,
                    kind: 'notice',
                    title: item.title,
                    body: item.content,
                    createdAt: item.createdAt,
                }),
            ),
            ...(messages.data ?? []).map(
                (item): InboxItem => ({
                    id: `message:${item.id}`,
                    kind: 'message',
                    title: item.title,
                    body: item.content,
                    createdAt: item.createdAt,
                }),
            ),
        ];
        return list.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }, [transactions.data, notices.data, messages.data]);

    const unreadCount = useMemo(
        () => items.filter((item) => item.createdAt.getTime() > lastReadAt).length,
        [items, lastReadAt],
    );

    return {
        userId,
        items,
        lastReadAt,
        unreadCount,
        isPending: enabled && transactions.isPending && notices.isPending && messages.isPending,
        isError: transactions.isError && notices.isError && messages.isError,
        refetch: () =>
            Promise.allSettled([transactions.refetch(), notices.refetch(), messages.refetch()]),
    };
}
