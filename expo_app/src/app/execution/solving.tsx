import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAlarms } from '@/features/alarm/hooks/useAlarms';
import { useAlarmStoreHydrated } from '@/features/alarm/hooks/useAlarmStoreHydrated';
import {
    type ExecutionResult,
    useExecutionStore,
} from '@/features/execution/hooks/useExecutionStore';
import { usePreventBack } from '@/features/execution/hooks/usePreventBack';
import { useUser } from '@/features/user/hooks/useUser';
import { useGeneratedQuestion } from '@/features/question/hooks/useGeneratedQuestion';
import { useQuestionAttempt } from '@/features/question/hooks/useQuestionAttempt';
import type { AttemptInput } from '@/features/question/api/attempts';
import SelectionRow from '@/features/question/components/SelectionRow';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import { useAlarmStore } from '@/features/alarm/hooks/useAlarmStore';
import {
    completeOccurrence,
    cancelOccurrence,
    getOccurrence,
    replaceGenerationRequest,
    saveQuestion,
    saveSelection,
    saveScore,
    saveSubmission,
    saveResult,
    restoreOutcome,
    type ExecutionOccurrence,
    type SavedScore,
} from '@/features/execution/occurrences';

export default function SolvingScreen() {
    usePreventBack();
    const { alarmId, occurrenceId } = useLocalSearchParams<{
        alarmId: string;
        occurrenceId?: string;
    }>();
    const hydrated = useAlarmStoreHydrated();
    const { alarms } = useAlarms();
    const alarm = alarms.find((item) => item.id === alarmId);
    const userId = useUser().data?.id;
    const [occurrence, setOccurrence] = useState<ExecutionOccurrence | null>(null);
    const [occurrenceError, setOccurrenceError] = useState(false);
    const [savingSelection, setSavingSelection] = useState(false);
    const selectionSaving = useRef(false);
    const generated = useGeneratedQuestion(
        hydrated && (!occurrenceId || (occurrence && !occurrence.question)) ? alarmId : undefined,
        occurrenceId ? occurrence?.studyPrompt : hydrated ? (alarm?.studyPrompt ?? '') : undefined,
        occurrenceId ? occurrence?.difficulty : hydrated ? (alarm?.difficulty ?? '') : undefined,
        occurrenceId ? (occurrence?.challengePercent ?? 0) : (alarm?.challengePercent ?? 0),
        occurrenceId ? occurrence?.generationRequestId : undefined,
        occurrenceId ? occurrence?.customDifficulty : alarm?.customDifficulty,
    );
    const question = occurrenceId
        ? occurrence?.question && {
              ...occurrence.question,
              createdAt: new Date(occurrence.question.createdAt),
          }
        : generated.question;
    const { submit } = useQuestionAttempt();
    const setOutcome = useExecutionStore((state) => state.setOutcome);

    const [selected, setSelected] = useState<string | null>(null);
    const [pending, setPending] = useState<AttemptInput | null>(null);
    const pendingRef = useRef<AttemptInput | null>(null);
    const scored = useRef<SavedScore | null>(null);
    const processingRef = useRef(false);
    const [processing, setProcessing] = useState(false);
    const [submitFailed, setSubmitFailed] = useState(false);
    const startedAt = useRef(Date.now());
    const requestId = useRef(randomUUID());
    const retriedGeneration = useRef<string | null>(null);

    useEffect(() => {
        if (!occurrenceId || !hydrated || !userId) return;
        let active = true;
        getOccurrence(occurrenceId)
            .then(async (record) => {
                if (!active) return;
                if (!record || record.alarmId !== alarmId || record.userId !== userId)
                    throw new Error('Invalid solving occurrence.');
                if (record.state === 'result_saved' || record.state === 'completed') {
                    if (!record.result || record.resultViewedAt) {
                        router.replace('/');
                        return;
                    }
                    if (record.state === 'result_saved') await completeOccurrence(occurrenceId);
                    if (active) {
                        setOutcome(restoreOutcome(record));
                        router.replace({
                            pathname: '/execution/completed',
                            params: { occurrenceId },
                        });
                    }
                    return;
                }
                if (
                    !['solving', 'submitting', 'submitted'].includes(record.state) ||
                    record.dismissed
                )
                    throw new Error('Invalid solving occurrence.');
                setOccurrence(record);
                scored.current = record.scored ?? null;
                setSelected(record.selected ?? null);
                if (record.startedAt) startedAt.current = record.startedAt;
                if (record.submission) {
                    const input = {
                        ...record.submission,
                        solvedAt: new Date(record.submission.solvedAt),
                    };
                    pendingRef.current = input;
                    setPending(input);
                    setSubmitFailed(true);
                }
            })
            .catch((error: unknown) => {
                console.error(error);
                if (active) setOccurrenceError(true);
            });
        return () => {
            active = false;
        };
    }, [occurrenceId, hydrated, alarmId, userId, setOutcome]);

    useEffect(() => {
        if (!occurrenceId || !occurrence || occurrence.question || !generated.question) return;
        let active = true;
        saveQuestion(occurrenceId, generated.question, generated.preparationId)
            .then((record) => {
                if (active) {
                    setOccurrence(record);
                    startedAt.current = record.startedAt ?? Date.now();
                }
            })
            .catch((error: unknown) => {
                console.error(error);
                if (active) setOccurrenceError(true);
            });
        return () => {
            active = false;
        };
    }, [occurrenceId, occurrence, generated.question]);

    useEffect(() => {
        if (!occurrenceId && question) startedAt.current = Date.now();
    }, [occurrenceId, question]);

    const finish = async (input: AttemptInput) => {
        if (!question || processingRef.current) return;
        if (!input.preparationId) {
            console.error('The saved submission has no paid preparation.');
            setOccurrenceError(true);
            return;
        }
        processingRef.current = true;
        setProcessing(true);
        setSubmitFailed(false);
        try {
            let score = scored.current;
            if (!score) {
                const attempt = await submit.mutateAsync(input);
                if (!attempt.correctAnswer || !attempt.explanation)
                    throw new Error('Invalid scored attempt.');
                score = {
                    isCorrect: attempt.isCorrect,
                    correctAnswer: attempt.correctAnswer,
                    explanation: attempt.explanation,
                };
                if (occurrenceId) await saveScore(occurrenceId, score);
                scored.current = score;
            }
            const result: ExecutionResult = input.giveUp
                ? 'giveup'
                : score.isCorrect
                  ? 'correct'
                  : 'wrong';
            const outcome = {
                alarmId,
                question: {
                    ...question,
                    answer: score.correctAnswer,
                    explanation: score.explanation,
                },
                result,
                submittedAnswer: input.submittedAnswer,
                solveTime: input.solveTime,
                deducted: 0,
            };
            if (input.preparationId && userId) {
                useAlarmStore.getState().enqueueQuestionPreparation(userId, alarmId);
            }
            if (occurrenceId) {
                await saveResult(occurrenceId, outcome);
                await completeOccurrence(occurrenceId);
            }
            setOutcome(outcome);
            router.replace({
                pathname: '/execution/completed',
                params: occurrenceId ? { occurrenceId } : {},
            });
        } catch {
            setSubmitFailed(true);
        } finally {
            processingRef.current = false;
            setProcessing(false);
        }
    };

    const start = async (answer: string | null) => {
        if (!question || pendingRef.current) return;
        const preparationId = occurrenceId ? occurrence?.preparationId : generated.preparationId;
        if (!preparationId) {
            console.error('The question has no paid preparation.');
            setOccurrenceError(true);
            return;
        }
        const input: AttemptInput = {
            requestId: occurrence?.submissionRequestId ?? requestId.current,
            questionId: question.id,
            preparationId,
            submittedAnswer: answer,
            ...(answer === null ? { giveUp: true } : {}),
            solvedAt: new Date(),
            solveTime: Math.min(
                86_400,
                Math.max(1, Math.round((Date.now() - startedAt.current) / 1000)),
            ),
        };
        pendingRef.current = input;
        setPending(input);
        try {
            if (occurrenceId) {
                if (!input.requestId) throw new Error('Missing submission request ID.');
                setOccurrence(
                    await saveSubmission(occurrenceId, {
                        ...input,
                        requestId: input.requestId,
                        solvedAt: input.solvedAt.toISOString(),
                    }),
                );
            }
            void finish(input);
        } catch (error) {
            console.error(error);
            pendingRef.current = null;
            setPending(null);
            setOccurrenceError(true);
        }
    };

    const retryQuestion = async () => {
        try {
            if (occurrenceId && generated.isError) {
                if (!occurrence || retriedGeneration.current === occurrence.generationRequestId)
                    return;
                retriedGeneration.current = occurrence.generationRequestId;
                setOccurrence(await replaceGenerationRequest(occurrenceId, randomUUID()));
            } else {
                generated.retry();
            }
        } catch (error) {
            retriedGeneration.current = null;
            console.error(error);
            setOccurrenceError(true);
        }
    };

    const leaveWithoutQuestion = async () => {
        if (occurrenceId) {
            try {
                await cancelOccurrence(occurrenceId);
            } catch (error) {
                console.error('Could not cancel the unavailable question occurrence.', error);
            }
        }
        router.replace('/');
    };

    const selectAnswer = async (selection: string) => {
        if (selectionSaving.current) return;
        if (!occurrenceId) {
            setSelected(selection);
            return;
        }
        selectionSaving.current = true;
        setSavingSelection(true);
        try {
            const record = await saveSelection(occurrenceId, selection);
            setOccurrence(record);
            setSelected(selection);
        } catch (error) {
            console.error(error);
            setOccurrenceError(true);
        } finally {
            selectionSaving.current = false;
            setSavingSelection(false);
        }
    };

    if (occurrenceError) {
        return (
            <SafeAreaView className='flex-1 bg-background items-center justify-center gap-4 p-4'>
                <Text className='text-danger'>
                    풀이 상태를 저장하거나 복구하지 못했어요. 앱을 다시 열어 주세요.
                </Text>
                <ConFirmButton text='알람 끄고 나가기' onPress={() => void leaveWithoutQuestion()} />
            </SafeAreaView>
        );
    }

    if (generated.isError && !question) {
        return (
            <SafeAreaView className='flex-1 bg-background items-center justify-center gap-4 p-4'>
                <Text className='text-foreground'>문제를 불러오지 못했어요. 알람은 이미 꺼졌습니다.</Text>
                <ConFirmButton text='다시 시도' onPress={() => void retryQuestion()} />
                <ConFirmButton text='알람 끄고 나가기' variant='danger' onPress={() => void leaveWithoutQuestion()} />
            </SafeAreaView>
        );
    }

    if (!hydrated || !question || (occurrenceId ? !occurrence : generated.isPending)) {
        return (
            <SafeAreaView className='flex-1 bg-background items-center justify-center gap-4'>
                <ActivityIndicator />
                <Text className='text-foreground-secondary'>문제를 준비하고 있어요</Text>
                {hydrated ? (
                    <ConFirmButton text='알람 끄고 나가기' variant='danger' onPress={() => void leaveWithoutQuestion()} />
                ) : null}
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
                    정답이면 예약된 페널티 코인을 돌려드려요.
                </Text>
                <View className='gap-3'>
                    {question.selections.map((selection) => (
                        <SelectionRow
                            key={selection}
                            label={selection}
                            selected={selected === selection}
                            disabled={pending !== null || savingSelection}
                            onPress={() => void selectAnswer(selection)}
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
                            disabled={selected === null || pending !== null || savingSelection}
                            onPress={() => void start(selected)}
                        />
                        <ConFirmButton
                            text='포기하기'
                            variant='danger'
                            size='lg'
                            disabled={pending !== null || savingSelection}
                            onPress={() => void start(null)}
                        />
                    </>
                )}
            </View>
        </SafeAreaView>
    );
}
