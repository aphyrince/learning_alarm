import { useEffect, useState } from 'react';
import { FlatList, RefreshControl } from 'react-native';
import PageLayout from '@/shared/PageLayout';
import Text from '@/shared/Text';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import InboxItemCard from '@/features/inbox/components/InboxItemCard';
import { useInbox } from '@/features/inbox/hooks/useInbox';
import { useInboxStore } from '@/features/inbox/hooks/useInboxStore';

// 코인 사용·획득, 공지사항, 개별 메시지를 모아 보여 주는 알림함.
export default function NotificationsScreen() {
    const { t } = useTranslation();
    const { userId, items, lastReadAt, isPending, isError, refetch } = useInbox();
    // 연 순간의 기준으로 새 알림을 표시하고, 화면을 열었으니 모두 읽은 것으로 기록한다.
    const [readBefore] = useState(lastReadAt);
    const [refreshing, setRefreshing] = useState(false);

    useEffect(() => {
        if (userId) useInboxStore.getState().markRead(userId);
    }, [userId, items.length]);

    const refresh = async () => {
        setRefreshing(true);
        await refetch();
        setRefreshing(false);
    };

    return (
        <PageLayout title={t('setting.notifications.inbox')}>
            {!userId && <Text className='text-foreground-secondary'>{t('inbox.loginRequired')}</Text>}
            {isPending && <Text className='text-foreground-secondary'>{t('common.loading')}</Text>}
            {isError && <Text className='text-danger'>{t('inbox.loadFailed')}</Text>}
            <FlatList
                data={items}
                keyExtractor={(item) => item.id}
                renderItem={({ item }) => (
                    <InboxItemCard item={item} unread={item.createdAt.getTime() > readBefore} />
                )}
                contentContainerStyle={{ gap: 8, paddingBottom: 64 }}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
                ListEmptyComponent={
                    userId && !isPending && !isError ? (
                        <Text className='text-foreground-secondary text-center py-8'>
                            {t('inbox.empty')}
                        </Text>
                    ) : undefined
                }
            />
        </PageLayout>
    );
}
