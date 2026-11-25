import { useMemo, useState } from 'react';
import { FlatList, Text, TextInput, View } from 'react-native';
import PageLayout from '@/shared/PageLayout';
import QuestionCard from '@/features/question/components/QuestionCard';
import { useQuestions } from '@/features/question/hooks/useQuestion';
import { useQuestionAttempt } from '@/features/question/hooks/useQuestionAttempt';
import { latestAttemptByQuestion } from '@/features/question/utils/attempts';

export default function QuestionsScreen() {
    const questions = useQuestions();
    const { attempts } = useQuestionAttempt();
    const [keyword, setKeyword] = useState('');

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
                placeholder='분야, 주제, 문제 검색'
                textAlignVertical='center'
            />
            <FlatList
                data={filtered}
                keyExtractor={(question) => question.id}
                renderItem={({ item }) => (
                    <QuestionCard question={item} attempt={latest.get(item.id)} />
                )}
                contentContainerStyle={{ gap: 16, paddingBottom: 80 }}
                refreshing={questions.isRefetching}
                onRefresh={() => {
                    questions.refetch();
                    attempts.refetch();
                }}
                ListEmptyComponent={
                    <View className='items-center py-16'>
                        {questions.isPending && (
                            <Text className='text-foreground-secondary'>불러오는 중...</Text>
                        )}
                        {questions.isError && (
                            <Text className='text-danger'>문제를 불러오지 못했습니다.</Text>
                        )}
                        {questions.isSuccess && (
                            <Text className='text-foreground-secondary'>문제가 없습니다.</Text>
                        )}
                    </View>
                }
            />
        </PageLayout>
    );
}
