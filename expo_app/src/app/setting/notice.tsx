import { useMemo, useState } from 'react';
import { RefreshControl, SectionList, TextInput, View } from 'react-native';
import { Megaphone, Search } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import PageLayout from '@/shared/PageLayout';
import Text from '@/shared/Text';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import NoticeCard from '@/features/notice/components/NoticeCard';
import { useNotices } from '@/features/notice/hooks/useNotice';

export default function NoticeScreen() {
    const { t } = useTranslation();
    const { data, isPending, isError, refetch, isRefetching } = useNotices();
    const [keyword, setKeyword] = useState('');
    const secondary = useUnstableNativeVariable('--color-foreground-secondary');

    // 고정 공지를 위에 따로 모으고, 검색어가 있으면 제목과 내용에서 찾는다.
    const sections = useMemo(() => {
        const word = keyword.trim().toLowerCase();
        const matched = (data ?? []).filter(
            (notice) =>
                !word ||
                notice.title.toLowerCase().includes(word) ||
                notice.content.toLowerCase().includes(word),
        );
        return [
            { key: 'pinned', title: t('notice.pinned'), data: matched.filter((n) => n.isPinned) },
            { key: 'all', title: t('notice.all'), data: matched.filter((n) => !n.isPinned) },
        ].filter((section) => section.data.length > 0);
    }, [data, keyword, t]);

    const empty = data !== undefined && sections.length === 0;

    return (
        <PageLayout title={t('setting.notice')}>
            <View className='flex flex-row items-center gap-2 rounded-full bg-surface px-4'>
                <Search size={18} color={secondary} />
                <TextInput
                    className='flex-1 py-3 text-foreground text-lg'
                    value={keyword}
                    onChangeText={setKeyword}
                    placeholder={t('common.search')}
                    placeholderTextColor={secondary}
                    returnKeyType='search'
                    clearButtonMode='while-editing'
                />
            </View>
            {isPending && <Text className='text-foreground-secondary'>{t('common.loading')}</Text>}
            {isError && <Text className='text-danger'>{t('notice.loadFailed')}</Text>}
            <SectionList
                sections={sections}
                keyExtractor={(notice) => notice.id}
                renderItem={({ item }) => <NoticeCard notice={item} />}
                renderSectionHeader={({ section }) => (
                    <Text className='text-foreground-secondary font-semibold pt-2 pb-1 bg-background'>
                        {section.title}
                    </Text>
                )}
                stickySectionHeadersEnabled={false}
                contentContainerStyle={{ gap: 12, paddingBottom: 64 }}
                refreshControl={
                    <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />
                }
                ListEmptyComponent={
                    empty ? (
                        <View className='items-center gap-3 py-16'>
                            <Megaphone size={40} color={secondary} />
                            <Text className='text-foreground-secondary'>
                                {t(keyword.trim() ? 'notice.noResult' : 'notice.empty')}
                            </Text>
                        </View>
                    ) : undefined
                }
            />
        </PageLayout>
    );
}
