import { useMemo, useState } from 'react';
import { ScrollView, Text } from 'react-native';
import PageLayout from '@/shared/PageLayout';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import NoticeCard from '@/features/notice/components/NoticeCard';
import { useNotices } from '@/features/notice/hooks/useNotice';

export default function NoticeScreen() {
    const { t } = useTranslation();
    const { data, isPending, isError } = useNotices();
    const [keyword, setKeyword] = useState('');

    const notices = useMemo(() => {
        const word = keyword.trim().toLowerCase();
        if (!data || !word) return data ?? [];
        return data.filter(
            (notice) =>
                notice.title.toLowerCase().includes(word) ||
                notice.content.toLowerCase().includes(word),
        );
    }, [data, keyword]);

    return (
        <PageLayout title={t('setting.notice')} onSearch={setKeyword}>
            {isPending && <Text className='text-foreground-secondary'>{t('common.loading')}</Text>}
            {isError && <Text className='text-danger'>{t('notice.loadFailed')}</Text>}
            {data && notices.length === 0 && (
                <Text className='text-foreground-secondary'>{t('notice.empty')}</Text>
            )}
            <ScrollView contentContainerClassName='gap-4 pb-16'>
                {notices.map((notice) => (
                    <NoticeCard key={notice.id} notice={notice} />
                ))}
            </ScrollView>
        </PageLayout>
    );
}
