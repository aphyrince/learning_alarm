import { useMemo, useState } from 'react';
import { FlatList, TextInput } from 'react-native';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import PageLayout from '@/shared/PageLayout';
import QuestionCard from '@/features/question/components/QuestionCard';
import { useQuestionRecords, useRecordSync } from '@/features/question/hooks/useQuestionRecords';
import EmptyQuestionCard from '@/features/question/components/EmptyQuestionCard';
import { useTabBarInset } from '@/shared/useTabBarInset';

export default function QuestionsScreen() {
    const { t } = useTranslation();
    const { records, isLoaded } = useQuestionRecords();
    const sync = useRecordSync();
    const [refreshing, setRefreshing] = useState(false);
    const [keyword, setKeyword] = useState('');
    const bottomInset = useTabBarInset();

    const filtered = useMemo(() => {
        const word = keyword.trim().toLowerCase();
        const list = Object.values(records ?? {}).sort(
            (a, b) => b.attempt.solvedAt.getTime() - a.attempt.solvedAt.getTime(),
        );
        if (!word) return list;
        return list.filter(({ question }) =>
            [question.topic, question.prompt, question.question].some((text) =>
                text.toLowerCase().includes(word),
            ),
        );
    }, [records, keyword]);

    const refresh = async () => {
        setRefreshing(true);
        await sync.refetch();
        setRefreshing(false);
    };

    return (
        <PageLayout>
            <TextInput
                className='w-full py-2 text-xl text-foreground border-b border-border focus:border-primary'
                value={keyword}
                onChangeText={setKeyword}
                placeholder={t('question.searchPlaceholder')}
                textAlignVertical='center'
            />
            <FlatList
                data={filtered}
                keyExtractor={(record) => record.question.id}
                renderItem={({ item }) => (
                    <QuestionCard question={item.question} attempt={item.attempt} />
                )}
                contentInsetAdjustmentBehavior='automatic'
                contentContainerStyle={{ gap: 16, paddingBottom: bottomInset }}
                refreshing={refreshing}
                onRefresh={() => void refresh()}
                ListEmptyComponent={
                    <EmptyQuestionCard
                        isPending={!isLoaded || (sync.isFetching && !refreshing)}
                        isError={sync.isError}
                    />
                }
            />
        </PageLayout>
    );
}
