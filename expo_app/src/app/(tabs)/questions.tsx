import { useMemo, useState } from 'react';
import { FlatList, TextInput } from 'react-native';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import PageLayout from '@/shared/PageLayout';
import QuestionCard from '@/features/question/components/QuestionCard';
import { useQuestions } from '@/features/question/hooks/useQuestion';
import { useQuestionAttempt } from '@/features/question/hooks/useQuestionAttempt';
import { latestAttemptByQuestion } from '@/features/question/utils/attempts';
import EmptyQuestionCard from '@/features/question/components/EmptyQuestionCard';
import { useTabBarInset } from '@/shared/useTabBarInset';

export default function QuestionsScreen() {
    const { t } = useTranslation();
    const questions = useQuestions();
    const { attempts } = useQuestionAttempt();
    const [keyword, setKeyword] = useState('');
    const bottomInset = useTabBarInset();

    const latest = useMemo(() => latestAttemptByQuestion(attempts.data), [attempts.data]);

    const filtered = useMemo(() => {
        const word = keyword.trim().toLowerCase();
        const list = [...(questions.data ?? [])].sort(
            (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
        );
        if (!word) return list;
        return list.filter((question) =>
            [question.topic, question.prompt, question.question].some((text) =>
                text.toLowerCase().includes(word),
            ),
        );
    }, [questions.data, keyword]);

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
                keyExtractor={(question) => question.id}
                renderItem={({ item }) => (
                    <QuestionCard question={item} attempt={latest.get(item.id)} />
                )}
                contentInsetAdjustmentBehavior='automatic'
                contentContainerStyle={{ gap: 16, paddingBottom: bottomInset }}
                refreshing={questions.isRefetching}
                onRefresh={() => {
                    questions.refetch();
                    attempts.refetch();
                }}
                ListEmptyComponent={
                    <EmptyQuestionCard
                        isPending={questions.isPending}
                        isError={questions.isError}
                        isSuccess={questions.isSuccess}
                    />
                }
            />
        </PageLayout>
    );
}
