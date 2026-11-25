import { useRef, useState } from 'react';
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
        hydrated ? alarm?.studyPrompt ?? '' : undefined,
        hydrated ? alarm?.difficulty ?? '' : undefined,
    );
    const spend = useSpendCoin();
    const setOutcome = useExecutionStore((state) => state.setOutcome);

    const [selected, setSelected] = useState<string | null>(null);
    const [pending, setPending] = useState<{ result: ExecutionResult; answer: string | null } | null>(
        null,
    );
    const [spendFailed, setSpendFailed] = useState(false);
    const startedAt = useRef(Date.now());
    // 차감 재시도 시 같은 값을 보내 중복 차감을 막는다.
    const requestId = useRef(randomUUID());

    const finish = async (result: ExecutionResult, answer: string | null) => {
        if (!question) return;
        setPending({ result, answer });
        setSpendFailed(false);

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
                    setSpendFailed(true);
                    return;
                }
            }
        }

        setOutcome({
            alarmId,
            question,
            result,
            submittedAnswer: answer,
            solveTime: Math.max(1, Math.round((Date.now() - startedAt.current) / 1000)),
            deducted,
        });
        router.replace('/execution/completed');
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

    const busy = pending !== null && !spendFailed;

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
                {spendFailed ? (
                    <Text className='text-danger text-center'>
                        코인 차감에 실패했어요. 다시 시도해 주세요.
                    </Text>
                ) : null}
            </ScrollView>
            <View className='p-4 pb-8 gap-3'>
                {spendFailed && pending ? (
                    <ConFirmButton
                        text='다시 시도'
                        size='lg'
                        onPress={() => finish(pending.result, pending.answer)}
                    />
                ) : (
                    <>
                        <ConFirmButton
                            text='제출하기'
                            size='lg'
                            isPending={busy && pending?.result !== 'giveup'}
                            disabled={selected === null || pending !== null}
                            onPress={() =>
                                finish(selected === question.answer ? 'correct' : 'wrong', selected)
                            }
                        />
                        <ConFirmButton
                            text='포기하기'
                            variant='danger'
                            size='lg'
                            disabled={pending !== null}
                            onPress={() => finish('giveup', null)}
                        />
                    </>
                )}
            </View>
        </SafeAreaView>
    );
}
