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
import { beginSolving, dismissOccurrence, getOccurrence, saveStopped } from '@/features/execution/occurrences';
import { getBalance } from '@/features/coin/api/balance';
import { PENALTY_COINS } from '@/features/execution/hooks/useExecutionStore';
import { usePreventBack } from '@/features/execution/hooks/usePreventBack';
import ConFirmButton from '@/features/user/components/ConFirmButton';

export default function RingingScreen() {
    usePreventBack();
    const { alarmId, occurrenceId, triggeredAt, nativeStop, nativeFailure, nativeAudioError } = useLocalSearchParams<{
        alarmId: string; occurrenceId?: string; triggeredAt?: string;
        nativeStop?: string; nativeFailure?: string; nativeAudioError?: string;
    }>();
    const hydrated = useAlarmStoreHydrated();
    const { alarms, update, isReady } = useAlarms();
    const alarm = alarms.find((item) => item.id === alarmId);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const processing = useRef(false);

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
            if (usesNativeAlarm() && !occurrenceId) throw new Error('Alarm occurrence is unavailable.');
            if (occurrenceId) {
                if (!alarm || !occurrenceId) throw new Error('Alarm occurrence is unavailable.');
                const native = usesNativeAlarm() ? getAlarmModule() : undefined;
                let record = await getOccurrence(occurrenceId);
                if (!record || record.state === 'ringing') {
                    if (native) await native.stopOccurrence(alarmId, occurrenceId);
                    else await stopRinging(alarm, alarmId);
                    const time = Number(triggeredAt);
                    record = await saveStopped(
                        occurrenceId, alarm, Number.isFinite(time) && time > 0 ? time : Date.now(),
                        randomUUID(), randomUUID(),
                    );
                }
                if (record.alarmId !== alarmId || record.userId !== alarm.userId) {
                    throw new Error('Alarm occurrence does not belong to this user.');
                }
                if (alarm.repeatDays.length === 0) update(alarm.id, { isEnabled: false });
                if (record.dismissed || record.state === 'completed') {
                    await native?.acknowledgeOccurrence(occurrenceId);
                    router.replace('/');
                    return;
                }
                if (record.state === 'stopped') {
                    const balance = await getBalance();
                    if (balance < PENALTY_COINS) {
                        await dismissOccurrence(occurrenceId);
                        await native?.acknowledgeOccurrence(occurrenceId);
                        router.replace('/');
                        return;
                    }
                    await beginSolving(occurrenceId);
                }
                await native?.acknowledgeOccurrence(occurrenceId);
                router.replace({ pathname: '/execution/solving', params: { alarmId, occurrenceId } });
                return;
            }
            await stopRinging(alarm, alarmId);
            if (alarm && alarm.repeatDays.length === 0) update(alarm.id, { isEnabled: false });
            const balance = await getBalance();
            await acknowledgeAlarmStop(alarmId);
            // 잔액이 부족하면 문제 없이 알람만 끈다.
            if (balance < PENALTY_COINS) router.replace('/');
            else router.replace({ pathname: '/execution/solving', params: { alarmId } });
        } catch {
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
                    <Text className='text-danger text-center'>알람 소리를 다시 시작하고 있어요.</Text>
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
