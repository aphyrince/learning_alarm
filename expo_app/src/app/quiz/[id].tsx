import { useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import PageHeader from '@/shared/PageHeader';
import PageLayout from '@/shared/PageLayout';
import HorizonLine from '@/shared/HorizonLine';
import InfoRow from '@/shared/InfoRow';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import SelectionRow from '@/features/question/components/SelectionRow';
import { useQuestion } from '@/features/question/hooks/useQuestion';
import { useQuestionAttempt } from '@/features/question/hooks/useQuestionAttempt';
import {
    formatDateTime,
    formatSolveTime,
    latestAttemptByQuestion,
} from '@/features/question/utils/attempts';

export default function QuizScreen() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const { data: question, isPending, isError } = useQuestion(id);
    const { attempts, submit } = useQuestionAttempt();
    const [selected, setSelected] = useState<string | null>(null);
    const [retrying, setRetrying] = useState(false);
    // 문제를 연 시각부터 제출까지를 풀이 시간으로 잰다.
    const startedAt = useRef(Date.now());

    const latest = latestAttemptByQuestion(attempts.data).get(id);
    const justSubmitted = submit.data?.questionId === id ? submit.data : undefined;
    const attempt = justSubmitted ?? latest;
    const solving = !attempt || retrying;
    const correctAnswer = attempt?.correctAnswer ?? question?.answer;
    const explanation = attempt?.explanation ?? question?.explanation;

    const handleSubmit = async () => {
        if (!question || !selected) return;
        try {
            await submit.mutateAsync({
                questionId: question.id,
                submittedAnswer: selected,
                solvedAt: new Date(),
                solveTime: Math.max(0, Math.round((Date.now() - startedAt.current) / 1000)),
            });
            setRetrying(false);
        } catch (error) {
            console.error(error);
        }
    };

    const handleRetry = () => {
        submit.reset();
        setSelected(null);
        startedAt.current = Date.now();
        setRetrying(true);
    };

    if (!question) {
        return (
            <PageLayout>
                <PageHeader text='문제' />
                {isPending && <Text className='text-foreground-secondary'>불러오는 중...</Text>}
                {isError && <Text className='text-danger'>문제를 불러오지 못했습니다.</Text>}
            </PageLayout>
        );
    }

    return (
        <PageLayout>
            <PageHeader text={question.topic} />
            <ScrollView
                contentContainerClassName='gap-4 pb-16'
                showsVerticalScrollIndicator={false}
            >
                <View className='flex flex-row'>
                    <Text className='flex-1 text-foreground-secondary'>
                        {question.difficulty} · {question.createdAt.toLocaleDateString('ko-KR')}
                    </Text>
                </View>
                <Text className='text-foreground-secondary'>주제 : {question.prompt}</Text>
                <HorizonLine />
                <Text className='text-foreground text-xl font-semibold'>{question.question}</Text>

                <View className='gap-3'>
                    {question.selections.map((selection) => {
                        // 풀이 후에는 정답과 내가 고른 오답을 표시한다.
                        const state = solving
                            ? undefined
                            : selection === correctAnswer
                              ? 'correct'
                              : selection === attempt?.submittedAnswer
                                ? 'wrong'
                                : undefined;
                        return (
                            <SelectionRow
                                key={selection}
                                label={selection}
                                selected={solving && selected === selection}
                                state={state}
                                disabled={!solving}
                                onPress={() => setSelected(selection)}
                            />
                        );
                    })}
                </View>

                {solving ? (
                    <>
                        {submit.isError && (
                            <Text className='text-danger'>제출에 실패했습니다.</Text>
                        )}
                        <ConFirmButton
                            text='제출하기'
                            isPending={submit.isPending}
                            disabled={!selected}
                            onPress={handleSubmit}
                        />
                    </>
                ) : (
                    attempt && (
                        <>
                            <Text
                                className={
                                    attempt.isCorrect
                                        ? 'text-success text-2xl font-bold'
                                        : 'text-danger text-2xl font-bold'
                                }
                            >
                                {attempt.giveUp
                                    ? '포기했습니다.'
                                    : attempt.isCorrect
                                      ? '정답입니다!'
                                      : '오답입니다.'}
                            </Text>
                            {explanation ? (
                                <View className='bg-surface p-4 rounded-2xl gap-2'>
                                    <Text className='text-foreground-secondary'>해설</Text>
                                    <Text className='text-foreground'>{explanation}</Text>
                                </View>
                            ) : null}
                            <View>
                                <HorizonLine />
                                <InfoRow label='정답' value={correctAnswer ?? '—'} />
                                <InfoRow
                                    label='내가 고른 답'
                                    value={attempt.submittedAnswer ?? '—'}
                                />
                                <InfoRow
                                    label='풀이 일시'
                                    value={formatDateTime(attempt.solvedAt)}
                                />
                                <InfoRow
                                    label='풀이 시간'
                                    value={formatSolveTime(attempt.solveTime)}
                                />
                                <HorizonLine />
                            </View>
                            <ConFirmButton
                                variant='outline'
                                size='md'
                                text='다시 풀기'
                                onPress={handleRetry}
                            />
                        </>
                    )
                )}
            </ScrollView>
        </PageLayout>
    );
}
