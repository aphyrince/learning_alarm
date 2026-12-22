import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAlarms } from '@/features/alarm/hooks/useAlarms';
import { useAlarmStoreHydrated } from '@/features/alarm/hooks/useAlarmStoreHydrated';
import {
    type ExecutionResult,
    useExecutionStore,
} from '@/features/execution/hooks/useExecutionStore';
import { useKeepRinging } from '@/features/execution/hooks/useKeepRinging';
import { usePreventBack } from '@/features/execution/hooks/usePreventBack';
import { useUser } from '@/features/user/hooks/useUser';
import { useGeneratedQuestion } from '@/features/question/hooks/useGeneratedQuestion';
import { useSubmitAttempt } from '@/features/question/hooks/useQuestionAttempt';
import { saveRecords } from '@/features/question/records';
import type { AttemptInput } from '@/features/question/api/attempts';
import SelectionRow from '@/features/question/components/SelectionRow';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import { useAlarmStore } from '@/features/alarm/hooks/useAlarmStore';
import {
    completeOccurrence,
    getOccurrence,
    isSolving,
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
import { silenceAlarm } from '@/features/execution/ringing';
import { attachPreparedQuestion } from '@/features/execution/preparedQuestion';
import { difficultyLabel } from '@/features/question/utils/difficulty';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import Text from '@/shared/Text';

// 문제가 이 시간 안에 오지 않으면 계산 문제로 끌 수 있게 한다.
const SLOW_LOADING_MS = 20_000;

// 학습 문제를 푸는 화면. 결과가 저장될 때까지 알람은 계속 울린다.
export default function SolvingScreen() {
    usePreventBack();
    const { t } = useTranslation();
    const { alarmId, occurrenceId } = useLocalSearchParams<{
        alarmId: string;
        occurrenceId: string;
    }>();
    const hydrated = useAlarmStoreHydrated();
    const alarm = useAlarms().alarms.find((item) => item.id === alarmId);
    const userId = useUser().data?.id;
    const [occurrence, setOccurrence] = useState<ExecutionOccurrence | null>(null);
    const [occurrenceError, setOccurrenceError] = useState(false);
    const [savingSelection, setSavingSelection] = useState(false);
    // 기기에 저장된 문제를 먼저 확인한 뒤에만 서버에 문제를 요청한다.
    const [localChecked, setLocalChecked] = useState(false);
    const selectionSaving = useRef(false);
    const generated = useGeneratedQuestion(
        hydrated && localChecked && occurrence && !occurrence.question ? alarmId : undefined,
        occurrence?.studyPrompt,
        occurrence?.difficulty,
        occurrence?.challengePercent ?? 0,
        occurrence?.generationRequestId,
        occurrence?.customDifficulty,
    );
    const question = occurrence?.question && {
        ...occurrence.question,
        createdAt: new Date(occurrence.question.createdAt),
    };
    const submit = useSubmitAttempt();
    const setOutcome = useExecutionStore((state) => state.setOutcome);

    const [selected, setSelected] = useState<string | null>(null);
    const [pending, setPending] = useState<AttemptInput | null>(null);
    const pendingRef = useRef<AttemptInput | null>(null);
    const scored = useRef<SavedScore | null>(null);
    const processingRef = useRef(false);
    const [processing, setProcessing] = useState(false);
    const [submitFailed, setSubmitFailed] = useState(false);
    const startedAt = useRef(Date.now());
    const [loadingSlowly, setLoadingSlowly] = useState(false);
    const loading = !question && !generated.isError && !occurrenceError;
    // 문제를 푸는 동안에는 소리와 진동을 잠시 멈춘다.
    useKeepRinging(alarmId, occurrenceId, alarm, { paused: true });

    useEffect(() => {
        if (!hydrated || !userId) return;
        let active = true;
        getOccurrence(occurrenceId)
            .then(async (record) => {
                if (!active) return;
                if (!record || record.alarmId !== alarmId || record.userId !== userId)
                    throw new Error('Invalid solving occurrence.');
                if (record.state === 'result_saved' || record.state === 'completed') {
                    await silenceAlarm({ alarmId, occurrenceId, alarm });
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
                if (!isSolving(record)) throw new Error('Invalid solving occurrence.');
                const attached = record.question
                    ? null
                    : await attachPreparedQuestion(record).catch((error: unknown) => {
                          console.error('Could not use the question stored on this device.', error);
                          return null;
                      });
                if (!active) return;
                const current = attached ?? record;
                setOccurrence(current);
                setLocalChecked(true);
                scored.current = current.scored ?? null;
                setSelected(current.selected ?? null);
                if (current.startedAt) startedAt.current = current.startedAt;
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
        if (!occurrence || occurrence.question || !generated.question) return;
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
        if (!loading) return;
        const timer = setTimeout(() => setLoadingSlowly(true), SLOW_LOADING_MS);
        return () => clearTimeout(timer);
    }, [loading]);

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
                await saveScore(occurrenceId, score);
                // 기록을 저장하지 못해도 알람은 꺼야 한다. 빠진 기록은 다음 동기화에서 채워진다.
                await saveRecords(attempt.userId, [{ question, attempt }]).catch(console.error);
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
            await saveResult(occurrenceId, outcome);
            await completeOccurrence(occurrenceId);
            // 문제를 다 풀었으므로 이제 알람을 끈다.
            await silenceAlarm({ alarmId, occurrenceId, alarm });
            if (userId) useAlarmStore.getState().enqueueQuestionPreparation(userId, alarmId);
            setOutcome(outcome);
            router.replace({
                pathname: '/execution/completed',
                params: { occurrenceId },
            });
        } catch (error) {
            console.error(error);
            setSubmitFailed(true);
        } finally {
            processingRef.current = false;
            setProcessing(false);
        }
    };

    const start = async (answer: string | null) => {
        if (!question || !occurrence || pendingRef.current) return;
        const { preparationId, submissionRequestId } = occurrence;
        if (!preparationId) {
            console.error('The question has no paid preparation.');
            setOccurrenceError(true);
            return;
        }
        const input = {
            requestId: submissionRequestId,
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
            setOccurrence(
                await saveSubmission(occurrenceId, {
                    ...input,
                    solvedAt: input.solvedAt.toISOString(),
                }),
            );
            void finish(input);
        } catch (error) {
            console.error(error);
            pendingRef.current = null;
            setPending(null);
            setOccurrenceError(true);
        }
    };

    // 실패한 요청 ID로는 같은 결과만 돌아오므로 새 요청으로 바꾼다.
    const retryQuestion = async () => {
        try {
            setOccurrence(await replaceGenerationRequest(occurrenceId, randomUUID()));
        } catch (error) {
            console.error(error);
            setOccurrenceError(true);
        }
    };

    const switchToArithmetic = () =>
        router.replace({
            pathname: '/execution/arithmetic',
            params: { alarmId, occurrenceId, reason: 'unavailable' },
        });

    const selectAnswer = async (selection: string) => {
        if (selectionSaving.current) return;
        selectionSaving.current = true;
        setSavingSelection(true);
        try {
            setOccurrence(await saveSelection(occurrenceId, selection));
            setSelected(selection);
        } catch (error) {
            console.error(error);
            setOccurrenceError(true);
        } finally {
            selectionSaving.current = false;
            setSavingSelection(false);
        }
    };

    if (occurrenceError || (generated.isError && !question)) {
        return (
            <SafeAreaView className='flex-1 bg-background items-center justify-center gap-4 p-4'>
                <Text className='text-foreground text-center'>
                    {t(occurrenceError ? 'solving.stateFailed' : 'solving.loadFailed')}
                </Text>
                {!occurrenceError && (
                    <ConFirmButton text={t('common.retry')} onPress={() => void retryQuestion()} />
                )}
                <ConFirmButton
                    text={t('solving.useArithmetic')}
                    variant='outline'
                    onPress={switchToArithmetic}
                />
            </SafeAreaView>
        );
    }

    if (!question) {
        return (
            <SafeAreaView className='flex-1 bg-background items-center justify-center gap-4 p-4'>
                <ActivityIndicator />
                <Text className='text-foreground-secondary'>{t('solving.preparing')}</Text>
                {loadingSlowly && (
                    <ConFirmButton
                        text={t('solving.useArithmetic')}
                        variant='outline'
                        onPress={switchToArithmetic}
                    />
                )}
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView className='flex-1 bg-background'>
            <ScrollView contentContainerClassName='p-4 gap-4'>
                <Text className='text-foreground-secondary'>
                    {question.topic} · {difficultyLabel(question.difficulty, t)}
                </Text>
                <Text className='text-foreground text-2xl font-semibold'>{question.question}</Text>
                <Text className='text-danger text-sm'>{t('solving.refundNotice')}</Text>
                <View className='gap-3'>
                    {question.selections.map((selection, index) => (
                        <Animated.View key={selection} entering={FadeInDown.delay(index * 60)}>
                            <SelectionRow
                                label={selection}
                                selected={selected === selection}
                                disabled={pending !== null || savingSelection}
                                onPress={() => void selectAnswer(selection)}
                            />
                        </Animated.View>
                    ))}
                </View>
                {submitFailed ? (
                    <Text className='text-danger text-center'>{t('solving.submitFailed')}</Text>
                ) : null}
            </ScrollView>
            <View className='p-4 pb-8 gap-3'>
                {submitFailed && pending ? (
                    <>
                        <ConFirmButton
                            text={t('common.retry')}
                            onPress={() => void finish(pending)}
                        />
                        <ConFirmButton
                            text={t('solving.useArithmetic')}
                            variant='outline'
                            onPress={switchToArithmetic}
                        />
                    </>
                ) : (
                    <>
                        <ConFirmButton
                            text={t('solving.submit')}
                            size='lg'
                            isPending={processing}
                            disabled={selected === null || pending !== null || savingSelection}
                            onPress={() => void start(selected)}
                        />
                        <ConFirmButton
                            text={t('solving.giveUp')}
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
