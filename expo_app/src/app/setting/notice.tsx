import { useMemo, useState } from 'react';
import { ScrollView, Text, TextInput } from 'react-native';
import PageHeader from '@/shared/PageHeader';
import PageLayout from '@/shared/PageLayout';
import NoticeCard from '@/features/notice/components/NoticeCard';
import { useNotices } from '@/features/notice/hooks/useNotice';

export default function NoticeScreen() {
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
        <PageLayout>
            <PageHeader text='공지사항' />
            <TextInput
                className='w-full py-2 text-xl text-foreground border-b border-border focus:border-primary'
                value={keyword}
                onChangeText={setKeyword}
                placeholder='검색'
                textAlignVertical='center'
            />
            {isPending && <Text className='text-foreground-secondary'>불러오는 중...</Text>}
            {isError && <Text className='text-danger'>공지사항을 불러오지 못했습니다.</Text>}
            {data && notices.length === 0 && (
                <Text className='text-foreground-secondary'>공지사항이 없습니다.</Text>
            )}
            <ScrollView contentContainerClassName='gap-4 pb-16'>
                {notices.map((notice) => (
                    <NoticeCard key={notice.id} notice={notice} />
                ))}
            </ScrollView>
        </PageLayout>
    );
}
