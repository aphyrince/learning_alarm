import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, Vibration, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAlarms } from '@/features/alarm/hooks/useAlarms';
import { useAlarmStoreHydrated } from '@/features/alarm/hooks/useAlarmStoreHydrated';
import { acknowledgeAlarmStop, stopRinging } from '@/features/alarm/notifications/scheduler';
import { usesNativeAlarm } from '../../../modules/alarm-module/src';
import { getAlarmModule } from '../../../modules/alarm-module/src';
import { randomUUID } from 'expo-crypto';
import {
    beginSolving,
    dismissOccurrence,
    getOccurrence,
    replaceGenerationRequest,
    saveStopped,
} from '@/features/execution/occurrences';
import { queueQuestionPreparation } from '@/features/question/api/recommendations';
import { ApiError } from '@/lib/api/request';
import { useAlarmStore } from '@/features/alarm/hooks/useAlarmStore';
import { usePreventBack } from '@/features/execution/hooks/usePreventBack';
import ConFirmButton from '@/features/user/components/ConFirmButton';

export default function RingingScreen() {
    usePreventBack();
    const { alarmId, occurrenceId, triggeredAt, nativeStop, nativeFailure, nativeAudioError } =
        useLocalSearchParams<{
            alarmId: string;
            occurrenceId?: string;
            triggeredAt?: string;
            nativeStop?: string;
            nativeFailure?: string;
            nativeAudioError?: string;
        }>();
    const hydrated = useAlarmStoreHydrated();
    const { alarms, isReady } = useAlarms();
    const alarm = alarms.find((item) => item.id === alarmId);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const processing = useRef(false);
    const fallbackRequestId = useRef(randomUUID());

    // 화면이 떠 있는 동안 계속 진동한다.
    useEffect(() => {
        if (!usesNativeAlarm()) Vibration.vibrate([500, 500], true);
        return () => Vibration.cancel();
    }, []);

    const turnOff = async () => {
        if (processing.current) return;
        processing.current = true;
        Vibration.cancel();
        setBusy(true);
        setFailed(false);

        try {
            if (usesNativeAlarm() && !occurrenceId)
                throw new Error('Alarm occurrence is unavailable.');
            if (occurrenceId) {
                if (!alarm || !occurrenceId) throw new Error('Alarm occurrence is unavailable.');
                const native = usesNativeAlarm() ? getAlarmModule() : undefined;
                let record = await getOccurrence(occurrenceId);
                if (!record || record.state === 'ringing') {
                    if (native) await native.stopOccurrence(alarmId, occurrenceId);
                    else await stopRinging(alarm, alarmId);
                    const time = Number(triggeredAt);
                    record = await saveStopped(
                        occurrenceId,
                        alarm,
                        Number.isFinite(time) && time > 0 ? time : Date.now(),
                        randomUUID(),
                        randomUUID(),
                    );
                }
                if (record.alarmId !== alarmId || record.userId !== alarm.userId) {
                    throw new Error('Alarm occurrence does not belong to this user.');
                }
                if (alarm.repeatDays.length === 0)
                    useAlarmStore.getState().disableFiredOneShot(alarm.userId, alarm.id);
                if (record.dismissed || record.state === 'completed') {
                    await native?.acknowledgeOccurrence(occurrenceId);
                    router.replace('/');
                    return;
                }
                if (record.state === 'stopped') {
                    try {
                        const prepared = await queueQuestionPreparation({
                            alarmId,
                            requestId: record.generationRequestId,
                            studyPrompt: record.studyPrompt,
                            difficulty: record.difficulty,
                            customDifficulty: record.customDifficulty,
                            challengePercent: record.challengePercent,
                        });
                        if (prepared.status === 'failed' || prepared.status === 'cancelled') {
                            await replaceGenerationRequest(occurrenceId, randomUUID());
                            throw new Error('Question preparation failed.');
                        }
                    } catch (error) {
                        if (error instanceof ApiError && error.code === 'INSUFFICIENT_BALANCE') {
                            await dismissOccurrence(occurrenceId);
                            await native?.acknowledgeOccurrence(occurrenceId);
                            router.replace('/');
                            return;
                        }
                        throw error;
                    }
                    await beginSolving(occurrenceId);
                }
                await native?.acknowledgeOccurrence(occurrenceId);
                router.replace({
                    pathname: '/execution/solving',
                    params: { alarmId, occurrenceId },
                });
                return;
            }
            await stopRinging(alarm, alarmId);
            if (!alarm) throw new Error('Alarm is unavailable.');
            if (alarm.repeatDays.length === 0)
                useAlarmStore.getState().disableFiredOneShot(alarm.userId, alarm.id);
            try {
                const prepared = await queueQuestionPreparation({
                    alarmId,
                    requestId: fallbackRequestId.current,
                    studyPrompt: alarm.studyPrompt,
                    difficulty: alarm.difficulty,
                    customDifficulty: alarm.customDifficulty,
                    challengePercent: alarm.challengePercent ?? 0,
                });
                if (prepared.status === 'failed' || prepared.status === 'cancelled') {
                    fallbackRequestId.current = randomUUID();
                    throw new Error('Question preparation failed.');
                }
            } catch (error) {
                if (error instanceof ApiError && error.code === 'INSUFFICIENT_BALANCE') {
                    await acknowledgeAlarmStop(alarmId);
                    router.replace('/');
                    return;
                }
                throw error;
            }
            await acknowledgeAlarmStop(alarmId);
            router.replace({ pathname: '/execution/solving', params: { alarmId } });
        } catch (error) {
            console.error('Alarm stop or question preparation failed.', error);
            setFailed(true);
            setBusy(false);
            processing.current = false;
        }
    };

    useEffect(() => {
        if (nativeStop === '1' && hydrated && isReady && !failed) void turnOff();
    }, [nativeStop, hydrated, isReady, failed]);

    if (!hydrated || !isReady) {
        return (
            <SafeAreaView className='flex-1 bg-background items-center justify-center'>
                <ActivityIndicator />
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView className='flex-1 bg-background'>
            <View className='flex-1 items-center justify-center gap-4 p-4'>
                <Text className='text-foreground-secondary text-lg'>알람</Text>
                <Text className='text-foreground text-7xl font-bold'>{alarm?.time ?? '--:--'}</Text>
                {alarm?.memo ? (
                    <Text className='text-foreground text-xl text-center'>{alarm.memo}</Text>
                ) : null}
                {nativeFailure === '1' ? (
                    <Text className='text-danger text-center'>알람 소리를 시작하지 못했어요.</Text>
                ) : null}
                {nativeAudioError === '1' ? (
                    <Text className='text-danger text-center'>
                        알람 소리를 다시 시작하고 있어요.
                    </Text>
                ) : null}
                {failed ? (
                    <Text className='text-danger text-center'>
                        알람 정지 또는 잔액 확인에 실패했어요. 다시 시도해 주세요.
                    </Text>
                ) : null}
            </View>
            <View className='p-4 pb-8'>
                <ConFirmButton
                    text={failed ? '다시 시도' : '알람 끄기'}
                    size='lg'
                    disabled={busy}
                    onPress={turnOff}
                />
            </View>
        </SafeAreaView>
    );
}
