import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import type Alarm from '@/features/alarm/types/Alarm';
import { keepRinging } from '../ringing';

const REFRESH_INTERVAL_MS = 20_000;

// 알람 진행 화면이 떠 있는 동안 울림을 유지한다. 화면을 벗어나도 멈추지 않으며, 끄는 일은 silenceAlarm만 한다.
export function useKeepRinging(alarmId: string, occurrenceId: string, alarm?: Alarm) {
    useKeepAwake();

    useEffect(() => {
        const refresh = () =>
            void keepRinging({ alarmId, occurrenceId, alarm }).catch(console.error);
        refresh();
        const timer = setInterval(refresh, REFRESH_INTERVAL_MS);
        const appState = AppState.addEventListener('change', refresh);
        return () => {
            clearInterval(timer);
            appState.remove();
        };
    }, [alarmId, occurrenceId, alarm]);
}
