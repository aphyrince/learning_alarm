import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAlarms } from '@/features/alarm/hooks/useAlarms';
import { createArithmeticProblem } from '@/features/execution/arithmetic';
import { useKeepRinging } from '@/features/execution/hooks/useKeepRinging';
import { usePreventBack } from '@/features/execution/hooks/usePreventBack';
import {
    cancelOccurrence,
    dismissOccurrence,
    getOccurrence,
} from '@/features/execution/occurrences';
import { silenceAlarm } from '@/features/execution/ringing';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import { useShake } from '@/shared/useShake';
import Text from '@/shared/Text';

type Reason = 'insufficient_coins' | 'unavailable';

// 학습 문제 없이 끝난 발생 건을 닫는다. 이미 제출한 풀이는 결과를 다시 받을 수 있도록 남겨 둔다.
async function closeOccurrence(occurrenceId: string, reason?: Reason) {
    const occurrence = await getOccurrence(occurrenceId);
    if (!occurrence || occurrence.submission) return;
    if (reason === 'insufficient_coins') await dismissOccurrence(occurrenceId);
    else await cancelOccurrence(occurrenceId);
}

// 네트워크나 코인이 없어 학습 문제를 낼 수 없을 때 대신 푸는 계산 문제.
export default function ArithmeticScreen() {
    usePreventBack();
    const { t } = useTranslation();
    const { alarmId, occurrenceId, reason } = useLocalSearchParams<{
        alarmId: string;
        occurrenceId: string;
        reason?: Reason;
    }>();
    const alarm = useAlarms().alarms.find((item) => item.id === alarmId);
    const [problem, setProblem] = useState(createArithmeticProblem);
    const [answer, setAnswer] = useState('');
    const [message, setMessage] = useState('');
    const [stopping, setStopping] = useState(false);
    const { shake, shakeStyle } = useShake();
    // 문제를 푸는 동안에는 소리와 진동을 잠시 멈춘다.
    useKeepRinging(alarmId, occurrenceId, alarm, { paused: true });

    const submit = async () => {
        if (stopping || answer === '') return;
        if (Number(answer) !== problem.answer) {
            setMessage(t('arithmetic.wrong'));
            setProblem(createArithmeticProblem());
            setAnswer('');
            shake();
            return;
        }
        setStopping(true);
        try {
            await silenceAlarm({ alarmId, occurrenceId, alarm });
        } catch (error) {
            console.error(error);
            setMessage(t('arithmetic.stopFailed'));
            setStopping(false);
            return;
        }
        await closeOccurrence(occurrenceId, reason).catch(console.error);
        router.replace('/');
    };

    return (
        <SafeAreaView className='flex-1 bg-background'>
            <KeyboardAvoidingView
                className='flex-1'
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
                <ScrollView
                    keyboardShouldPersistTaps='handled'
                    contentContainerClassName='flex-grow justify-center gap-6 p-6'
                >
                    <Text className='text-foreground text-2xl font-bold text-center'>
                        {t('arithmetic.title')}
                    </Text>
                    {reason ? (
                        <Text className='text-foreground-secondary text-center'>
                            {t(
                                reason === 'insufficient_coins'
                                    ? 'arithmetic.insufficientCoins'
                                    : 'arithmetic.unavailable',
                            )}
                        </Text>
                    ) : null}
                    <Animated.View style={shakeStyle}>
                        <Animated.View key={problem.expression} entering={FadeIn}>
                            <Text className='text-primary text-4xl font-bold text-center'>
                                {problem.expression} = ?
                            </Text>
                        </Animated.View>
                    </Animated.View>
                    <TextInput
                        className='rounded-2xl border border-border bg-surface px-4 py-4 text-3xl text-center text-foreground focus:border-primary'
                        value={answer}
                        onChangeText={(text) => setAnswer(text.replace(/\D/g, ''))}
                        onSubmitEditing={() => void submit()}
                        placeholder={t('arithmetic.answer')}
                        accessibilityLabel={t('arithmetic.answer')}
                        keyboardType='number-pad'
                        maxLength={4}
                        autoFocus
                    />
                    {message ? <Text className='text-danger text-center'>{message}</Text> : null}
                    <ConFirmButton
                        text={t('solving.submit')}
                        isPending={stopping}
                        disabled={answer === ''}
                        onPress={() => void submit()}
                    />
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}
