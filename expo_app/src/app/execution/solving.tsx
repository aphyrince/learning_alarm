import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAlarms } from '@/features/alarm/hooks/useAlarms';
import { useAlarmStoreHydrated } from '@/features/alarm/hooks/useAlarmStoreHydrated';
import { useSpendCoin } from '@/features/coin/hooks/useSpendCoin';
import {
    type ExecutionResult,
    PENALTY_COINS,
    useExecutionStore,
} from '@/features/execution/hooks/useExecutionStore';
import { usePreventBack } from '@/features/execution/hooks/usePreventBack';
import { useGeneratedQuestion } from '@/features/question/hooks/useGeneratedQuestion';
import { useQuestionAttempt } from '@/features/question/hooks/useQuestionAttempt';
import type { AttemptInput } from '@/features/question/api/attempts';
import type QuestionAttempt from '@/features/question/types/QuestionAttempt';
import SelectionRow from '@/features/question/components/SelectionRow';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import { ApiError } from '@/lib/api/request';

export default function SolvingScreen() {
    usePreventBack();
    const { alarmId } = useLocalSearchParams<{ alarmId: string }>();
    const hydrated = useAlarmStoreHydrated();
    const { alarms } = useAlarms();
    const alarm = alarms.find((item) => item.id === alarmId);
    const { question, isError, isPending, retry } = useGeneratedQuestion(
        hydrated ? alarmId : undefined,
        hydrated ? alarm?.studyPrompt ?? '' : undefined,
        hydrated ? alarm?.difficulty ?? '' : undefined,
        alarm?.challengePercent ?? 0,
    );
    const { submit } = useQuestionAttempt();
    const spend = useSpendCoin();
    const setOutcome = useExecutionStore((state) => state.setOutcome);

    const [selected, setSelected] = useState<string | null>(null);
    const [pending, setPending] = useState<AttemptInput | null>(null);
    const pendingRef = useRef<AttemptInput | null>(null);
    const scored = useRef<QuestionAttempt | null>(null);
    const processingRef = useRef(false);
    const [processing, setProcessing] = useState(false);
    const [submitFailed, setSubmitFailed] = useState(false);
    const startedAt = useRef(Date.now());
    const requestId = useRef(randomUUID());

    useEffect(() => {
        if (question) startedAt.current = Date.now();
    }, [question]);

    const finish = async (input: AttemptInput) => {
        if (!question || processingRef.current) return;
        processingRef.current = true;
        setProcessing(true);
        setSubmitFailed(false);
        try {
            const attempt = scored.current ?? await submit.mutateAsync(input);
            scored.current = attempt;
            if (!attempt.correctAnswer || !attempt.explanation) throw new Error('Invalid scored attempt.');
            const result: ExecutionResult = input.giveUp ? 'giveup' : attempt.isCorrect ? 'correct' : 'wrong';
            let deducted = 0;
            if (result !== 'correct') {
                try {
                    await spend.mutateAsync({
                        amount: PENALTY_COINS,
                        description: result === 'wrong' ? '알람 문제 오답' : '알람 문제 포기',
                        requestId: requestId.current,
                    });
                    deducted = PENALTY_COINS;
                } catch (error) {
                    // 409는 잔액 부족 등으로 차감할 수 없는 경우이므로 그대로 진행한다.
                    if (!(error instanceof ApiError && error.status === 409)) {
                        throw error;
                    }
                }
            }

            setOutcome({
                alarmId,
                question: { ...question, answer: attempt.correctAnswer, explanation: attempt.explanation },
                result,
                submittedAnswer: input.submittedAnswer,
                solveTime: input.solveTime,
                deducted,
            });
            router.replace('/execution/completed');
        } catch {
            setSubmitFailed(true);
        } finally {
            processingRef.current = false;
            setProcessing(false);
        }
    };

    const start = (answer: string | null) => {
        if (!question || pendingRef.current) return;
        const input: AttemptInput = {
            requestId: requestId.current,
            questionId: question.id,
            submittedAnswer: answer,
            ...(answer === null ? { giveUp: true } : {}),
            solvedAt: new Date(),
            solveTime: Math.min(86_400, Math.max(1, Math.round((Date.now() - startedAt.current) / 1000))),
        };
        pendingRef.current = input;
        setPending(input);
        void finish(input);
    };

    if (isError) {
        return (
            <SafeAreaView className='flex-1 bg-background items-center justify-center gap-4 p-4'>
                <Text className='text-foreground'>문제를 불러오지 못했어요.</Text>
                <ConFirmButton text='다시 시도' onPress={retry} />
            </SafeAreaView>
        );
    }

    if (!hydrated || isPending || !question) {
        return (
            <SafeAreaView className='flex-1 bg-background items-center justify-center gap-4'>
                <ActivityIndicator />
                <Text className='text-foreground-secondary'>문제를 준비하고 있어요</Text>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView className='flex-1 bg-background'>
            <ScrollView contentContainerClassName='p-4 gap-4'>
                <Text className='text-foreground-secondary'>
                    {question.topic} · {question.difficulty}
                </Text>
                <Text className='text-foreground text-2xl font-semibold'>{question.question}</Text>
                <Text className='text-danger text-sm'>
                    오답이거나 포기하면 코인 {PENALTY_COINS}개가 차감돼요.
                </Text>
                <View className='gap-3'>
                    {question.selections.map((selection) => (
                        <SelectionRow
                            key={selection}
                            label={selection}
                            selected={selected === selection}
                            disabled={pending !== null}
                            onPress={() => setSelected(selection)}
                        />
                    ))}
                </View>
                {submitFailed ? (
                    <Text className='text-danger text-center'>
                        결과 저장 또는 코인 차감에 실패했어요. 다시 시도해 주세요.
                    </Text>
                ) : null}
            </ScrollView>
            <View className='p-4 pb-8 gap-3'>
                {submitFailed && pending ? (
                    <ConFirmButton
                        text='다시 시도'
                        size='lg'
                        onPress={() => void finish(pending)}
                    />
                ) : (
                    <>
                        <ConFirmButton
                            text='제출하기'
                            size='lg'
                            isPending={processing}
                            disabled={selected === null || pending !== null}
                            onPress={() => start(selected)}
                        />
                        <ConFirmButton
                            text='포기하기'
                            variant='danger'
                            size='lg'
                            disabled={pending !== null}
                            onPress={() => start(null)}
                        />
                    </>
                )}
            </View>
        </SafeAreaView>
    );
}
