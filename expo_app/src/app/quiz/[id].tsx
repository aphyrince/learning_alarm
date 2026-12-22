import { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import { difficultyLabel } from '@/features/question/utils/difficulty';
import PageLayout from '@/shared/PageLayout';
import HorizonLine from '@/shared/HorizonLine';
import InfoRow from '@/shared/InfoRow';
import Text from '@/shared/Text';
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
    const { t, locale } = useTranslation();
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
            <PageLayout title={t('question.title')}>
                {isPending && <Text className='text-foreground-secondary'>{t('common.loading')}</Text>}
                {isError && <Text className='text-danger'>{t('question.loadFailed')}</Text>}
            </PageLayout>
        );
    }

    return (
        <PageLayout title={question.topic}>
            <ScrollView
                contentContainerClassName='gap-4 pb-16'
                showsVerticalScrollIndicator={false}
            >
                <View className='flex flex-row'>
                    <Text className='flex-1 text-foreground-secondary'>
                        {difficultyLabel(question.difficulty, t)} · {question.createdAt.toLocaleDateString(locale)}
                    </Text>
                </View>
                <Text className='text-foreground-secondary'>
                    {t('question.prompt', { topic: question.prompt })}
                </Text>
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
                            <Text className='text-danger'>{t('question.submitFailed')}</Text>
                        )}
                        <ConFirmButton
                            text={t('question.submit')}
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
                                {t(
                                    attempt.giveUp
                                        ? 'question.resultGiveUp'
                                        : attempt.isCorrect
                                          ? 'question.resultCorrect'
                                          : 'question.resultWrong',
                                )}
                            </Text>
                            {explanation ? (
                                <View className='bg-surface p-4 rounded-2xl gap-2'>
                                    <Text className='text-foreground-secondary'>{t('question.explanation')}</Text>
                                    <Text className='text-foreground'>{explanation}</Text>
                                </View>
                            ) : null}
                            <View>
                                <HorizonLine />
                                <InfoRow label={t('question.answer')} value={correctAnswer ?? '—'} />
                                <InfoRow
                                    label={t('question.myAnswer')}
                                    value={attempt.submittedAnswer ?? '—'}
                                />
                                <InfoRow
                                    label={t('question.solvedAt')}
                                    value={formatDateTime(attempt.solvedAt, locale)}
                                />
                                <InfoRow
                                    label={t('question.solveTime')}
                                    value={formatSolveTime(attempt.solveTime, t)}
                                />
                                <HorizonLine />
                            </View>
                            <ConFirmButton
                                variant='outline'
                                size='md'
                                text={t('question.retry')}
                                onPress={handleRetry}
                            />
                        </>
                    )
                )}
            </ScrollView>
        </PageLayout>
    );
}
