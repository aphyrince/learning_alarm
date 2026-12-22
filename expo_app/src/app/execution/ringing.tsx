import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAlarms } from '@/features/alarm/hooks/useAlarms';
import { useAlarmStoreHydrated } from '@/features/alarm/hooks/useAlarmStoreHydrated';
import RingingBell from '@/features/execution/components/RingingBell';
import { useKeepRinging } from '@/features/execution/hooks/useKeepRinging';
import { usePreventBack } from '@/features/execution/hooks/usePreventBack';
import {
    beginSolving,
    isFinished,
    replaceGenerationRequest,
    saveStopped,
    type ExecutionOccurrence,
} from '@/features/execution/occurrences';
import { silenceAlarm } from '@/features/execution/ringing';
import {
    attachPreparedQuestion,
    hasPreparedQuestion,
} from '@/features/execution/preparedQuestion';
import { queueQuestionPreparation } from '@/features/question/api/recommendations';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import { useUser } from '@/features/user/hooks/useUser';
import { ApiError } from '@/lib/api/request';
import Text from '@/shared/Text';

const PREPARATION_TIMEOUT_MS = 15_000;

// 서버에 문제를 요청한다. 실패하면 다음 시도가 새 요청이 되도록 요청 ID를 바꿔 둔다.
async function prepareQuestion(occurrence: ExecutionOccurrence) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), PREPARATION_TIMEOUT_MS);
    try {
        const { status } = await queueQuestionPreparation(
            {
                alarmId: occurrence.alarmId,
                requestId: occurrence.generationRequestId,
                studyPrompt: occurrence.studyPrompt,
                difficulty: occurrence.difficulty,
                customDifficulty: occurrence.customDifficulty,
                challengePercent: occurrence.challengePercent,
            },
            controller.signal,
        );
        if (status === 'failed' || status === 'cancelled') {
            await replaceGenerationRequest(occurrence.occurrenceId, randomUUID());
            throw new Error('Question preparation failed.');
        }
    } finally {
        clearTimeout(timeout);
    }
}

function parseTriggeredAt(value?: string) {
    const time = Number(value);
    return Number.isFinite(time) && time > 0 ? time : Date.now();
}

// 알람이 울리는 화면. 여기서는 알람을 끌 수 없고 문제 풀이로만 넘어간다.
export default function RingingScreen() {
    usePreventBack();
    const { t } = useTranslation();
    const { alarmId, occurrenceId, triggeredAt, autoStart, audioError } = useLocalSearchParams<{
        alarmId: string;
        occurrenceId: string;
        triggeredAt?: string;
        // iOS 시스템 알람에서 이미 '문제 풀기'를 누르고 들어왔다.
        autoStart?: string;
        audioError?: string;
    }>();
    const hydrated = useAlarmStoreHydrated();
    const { isPending: userPending } = useUser();
    const alarm = useAlarms().alarms.find((item) => item.id === alarmId);
    const ready = hydrated && !userPending;
    const [busy, setBusy] = useState(false);
    const started = useRef(false);
    useKeepRinging(alarmId, occurrenceId, alarm);

    const startSolving = async () => {
        if (started.current) return;
        started.current = true;
        setBusy(true);
        try {
            if (!alarm) throw new Error('The ringing alarm no longer exists.');
            const occurrence = await saveStopped(
                occurrenceId,
                alarm,
                parseTriggeredAt(triggeredAt),
                randomUUID(),
                randomUUID(),
            );
            if (isFinished(occurrence)) {
                await silenceAlarm({ alarmId, occurrenceId, alarm });
                router.replace('/');
                return;
            }
            if (occurrence.state === 'stopped') {
                // 기기에 준비된 문제가 있으면 서버를 거치지 않고 바로 풀이를 시작한다.
                const stored = await hasPreparedQuestion(occurrence).catch(() => false);
                if (!stored) await prepareQuestion(occurrence);
                const solving = await beginSolving(occurrenceId);
                if (stored) {
                    await attachPreparedQuestion(solving).catch((error: unknown) => {
                        // 붙이지 못하면 풀이 화면이 서버에서 문제를 받아 온다.
                        console.error('Could not use the question stored on this device.', error);
                    });
                }
            }
            router.replace({ pathname: '/execution/solving', params: { alarmId, occurrenceId } });
        } catch (error) {
            // 문제를 준비할 수 없어도 풀지 않고 끌 수는 없게 계산 문제로 대신한다.
            console.error('Question preparation failed. Falling back to arithmetic.', error);
            const insufficientCoins =
                error instanceof ApiError && error.code === 'INSUFFICIENT_BALANCE';
            router.replace({
                pathname: '/execution/arithmetic',
                params: {
                    alarmId,
                    occurrenceId,
                    reason: insufficientCoins ? 'insufficient_coins' : 'unavailable',
                },
            });
        }
    };

    useEffect(() => {
        if (autoStart === '1' && ready) void startSolving();
    }, [autoStart, ready]);

    if (!ready) {
        return (
            <SafeAreaView className='flex-1 bg-background items-center justify-center'>
                <ActivityIndicator />
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView className='flex-1 bg-background'>
            <View className='flex-1 items-center justify-center gap-4 p-4'>
                <RingingBell />
                <Text className='mt-6 text-foreground text-7xl font-bold'>
                    {alarm?.time ?? '--:--'}
                </Text>
                {alarm?.memo ? (
                    <Text className='text-foreground text-xl text-center'>{alarm.memo}</Text>
                ) : null}
                <Text className='text-foreground-secondary text-lg text-center'>
                    {t('ringing.hint')}
                </Text>
                {audioError === '1' ? (
                    <Text className='text-danger text-center'>{t('native.audioError')}</Text>
                ) : null}
            </View>
            <View className='p-4 pb-8'>
                <ConFirmButton
                    text={t('ringing.solve')}
                    isPending={busy}
                    onPress={() => void startSolving()}
                />
            </View>
        </SafeAreaView>
    );
}
