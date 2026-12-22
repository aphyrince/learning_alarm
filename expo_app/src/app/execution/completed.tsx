import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { useCoinBalance } from '@/features/coin/hooks/useCoin';
import { useExecutionStore } from '@/features/execution/hooks/useExecutionStore';
import SelectionRow from '@/features/question/components/SelectionRow';
import { formatSolveTime } from '@/features/question/utils/attempts';
import InfoRow from '@/shared/InfoRow';
import PageLayout from '@/shared/PageLayout';
import Text from '@/shared/Text';
import { acknowledgeResult } from '@/features/execution/occurrences';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import ConFirmButton from '@/features/user/components/ConFirmButton';

const titleKeys = {
    correct: 'completed.correct',
    wrong: 'completed.wrong',
    giveup: 'completed.giveup',
} as const;

export default function CompletedScreen() {
    const { t } = useTranslation();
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
            // 결과를 비우면 아래 effect가 홈으로 보낸다.
            clear();
        } catch (error) {
            console.error(error);
            setError(true);
            setClosing(false);
        }
    };

    // 확인 처리 없이 나가면 결과 화면이 다시 열리므로, 뒤로 가기도 확인 버튼과 똑같이 처리한다.
    usePreventRemove(outcome !== null, () => void goHome());

    // 결과가 없으면(확인을 마쳤거나 앱 재시작 등) 홈으로 돌려보낸다.
    useEffect(() => {
        if (!outcome) router.replace('/');
    }, [outcome]);

    if (!outcome) return null;

    const { question, result, submittedAnswer, solveTime, deducted } = outcome;

    return (
        <PageLayout title={t('completed.title')}>
            <ScrollView contentContainerClassName='gap-4 pb-8'>
                {error ? <Text className='text-danger'>{t('completed.saveFailed')}</Text> : null}
                <Animated.View entering={ZoomIn.springify()}>
                    <Text
                        className={
                            result === 'correct'
                                ? 'text-success text-3xl font-bold text-center'
                                : 'text-danger text-3xl font-bold text-center'
                        }
                    >
                        {t(titleKeys[result])}
                    </Text>
                </Animated.View>
                <View className='bg-surface p-4 rounded-2xl gap-2'>
                    <InfoRow
                        label={t('question.solveTime')}
                        value={formatSolveTime(solveTime, t)}
                    />
                    <InfoRow
                        label={t('completed.deducted')}
                        value={deducted > 0 ? `-${deducted}` : t('completed.none')}
                    />
                    <InfoRow
                        label={t('completed.balance')}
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
                    <Text className='text-foreground font-semibold'>
                        {t('question.explanation')}
                    </Text>
                    <Text className='text-foreground-secondary'>{question.explanation}</Text>
                </View>
            </ScrollView>
            <View className='pb-8'>
                <ConFirmButton
                    text={t('common.confirm')}
                    isPending={closing}
                    onPress={() => void goHome()}
                />
            </View>
        </PageLayout>
    );
}
