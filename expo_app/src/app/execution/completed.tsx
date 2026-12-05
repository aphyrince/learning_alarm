import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useCoinBalance } from '@/features/coin/hooks/useCoin';
import { useExecutionStore } from '@/features/execution/hooks/useExecutionStore';
import { usePreventBack } from '@/features/execution/hooks/usePreventBack';
import SelectionRow from '@/features/question/components/SelectionRow';
import { formatSolveTime } from '@/features/question/utils/attempts';
import InfoRow from '@/shared/InfoRow';
import PageHeader from '@/shared/PageHeader';
import PageLayout from '@/shared/PageLayout';
import { acknowledgeResult } from '@/features/execution/occurrences';

const titles = {
    correct: '정답이에요!',
    wrong: '오답이에요',
    giveup: '포기했어요',
};

export default function CompletedScreen() {
    usePreventBack();
    const outcome = useExecutionStore((state) => state.outcome);
    const clear = useExecutionStore((state) => state.clear);
    const balance = useCoinBalance();
    const { occurrenceId } = useLocalSearchParams<{ occurrenceId?: string }>();
    const [error, setError] = useState(false);
    const [closing, setClosing] = useState(false);

    const goHome = async () => {
        if (closing) return;
        setClosing(true);
        try {
            if (occurrenceId) await acknowledgeResult(occurrenceId);
            clear();
            router.replace('/');
        } catch (error) {
            console.error(error);
            setError(true);
            setClosing(false);
        }
    };

    // 결과가 없으면(앱 재시작 등) 홈으로 돌려보낸다.
    useEffect(() => {
        if (!outcome) router.replace('/');
    }, [outcome]);

    if (!outcome) return null;

    const { question, result, submittedAnswer, solveTime, deducted } = outcome;

    return (
        <PageLayout>
            <PageHeader text='결과' onClose={() => void goHome()} />
            <ScrollView contentContainerClassName='gap-4 pb-8'>
                {error ? (
                    <Text className='text-danger'>
                        결과 확인을 저장하지 못했어요. 다시 시도해 주세요.
                    </Text>
                ) : null}
                <Text
                    className={
                        result === 'correct'
                            ? 'text-success text-3xl font-bold text-center'
                            : 'text-danger text-3xl font-bold text-center'
                    }
                >
                    {titles[result]}
                </Text>
                <View className='bg-surface p-4 rounded-2xl gap-2'>
                    <InfoRow label='풀이 시간' value={formatSolveTime(solveTime)} />
                    <InfoRow
                        label='추가 차감 코인'
                        value={deducted > 0 ? `-${deducted}` : '없음'}
                    />
                    <InfoRow
                        label='남은 코인'
                        value={balance.data !== undefined ? String(balance.data) : '-'}
                    />
                </View>
                <Text className='text-foreground text-xl font-semibold'>{question.question}</Text>
                <View className='gap-3'>
                    {question.selections.map((selection) => (
                        <SelectionRow
                            key={selection}
                            label={selection}
                            disabled
                            state={
                                selection === question.answer
                                    ? 'correct'
                                    : selection === submittedAnswer
                                      ? 'wrong'
                                      : undefined
                            }
                        />
                    ))}
                </View>
                <View className='bg-surface p-4 rounded-2xl gap-2'>
                    <Text className='text-foreground font-semibold'>해설</Text>
                    <Text className='text-foreground-secondary'>{question.explanation}</Text>
                </View>
            </ScrollView>
        </PageLayout>
    );
}
