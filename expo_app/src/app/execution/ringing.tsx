import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, Vibration, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAlarms } from '@/features/alarm/hooks/useAlarms';
import { useAlarmStoreHydrated } from '@/features/alarm/hooks/useAlarmStoreHydrated';
import { stopRinging } from '@/features/alarm/notifications/scheduler';
import { getBalance } from '@/features/coin/api/balance';
import { PENALTY_COINS } from '@/features/execution/hooks/useExecutionStore';
import { usePreventBack } from '@/features/execution/hooks/usePreventBack';
import ConFirmButton from '@/features/user/components/ConFirmButton';

export default function RingingScreen() {
    usePreventBack();
    const { alarmId } = useLocalSearchParams<{ alarmId: string }>();
    const hydrated = useAlarmStoreHydrated();
    const { alarms, update, isReady } = useAlarms();
    const alarm = alarms.find((item) => item.id === alarmId);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);

    // 화면이 떠 있는 동안 계속 진동한다.
    useEffect(() => {
        Vibration.vibrate([500, 500], true);
        return () => Vibration.cancel();
    }, []);

    const turnOff = async () => {
        Vibration.cancel();
        setBusy(true);
        setFailed(false);

        await stopRinging(alarm, alarmId);
        if (alarm && alarm.repeatDays.length === 0) update(alarm.id, { isEnabled: false });

        try {
            const balance = await getBalance();
            // 잔액이 부족하면 문제 없이 알람만 끈다.
            if (balance < PENALTY_COINS) router.replace('/');
            else router.replace({ pathname: '/execution/solving', params: { alarmId } });
        } catch {
            setFailed(true);
            setBusy(false);
        }
    };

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
                {failed ? (
                    <Text className='text-danger text-center'>
                        잔액을 확인하지 못했어요. 다시 시도해 주세요.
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
