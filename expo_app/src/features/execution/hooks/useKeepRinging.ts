import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import type Alarm from '@/features/alarm/types/Alarm';
import { keepRinging, pauseRinging, resumeRinging } from '../ringing';

const REFRESH_INTERVAL_MS = 20_000;
// 한 번에 멈추는 시간. 화면이 떠 있는 동안 REFRESH_INTERVAL_MS마다 연장한다.
const PAUSE_SECONDS = 60;

interface Options {
    // 문제를 푸는 화면에서는 소리와 진동을 잠시 멈춘다. 앱을 벗어나거나 화면을 닫으면 다시 울린다.
    paused?: boolean;
}

// 알람 진행 화면이 떠 있는 동안 울림을 유지한다. 화면을 벗어나도 멈추지 않으며, 끄는 일은 silenceAlarm만 한다.
export function useKeepRinging(
    alarmId: string,
    occurrenceId: string,
    alarm?: Alarm,
    { paused = false }: Options = {},
) {
    useKeepAwake();

    useEffect(() => {
        const ringing = { alarmId, occurrenceId, alarm };
        const refresh = () => {
            const kept = keepRinging(ringing);
            void (paused ? kept.then(() => pauseRinging(PAUSE_SECONDS)) : kept).catch(
                console.error,
            );
        };
        refresh();
        const timer = setInterval(refresh, REFRESH_INTERVAL_MS);
        const appState = AppState.addEventListener('change', (state) => {
            // 풀이 화면을 두고 앱을 벗어나면 바로 다시 울린다.
            if (paused && state !== 'active') {
                void resumeRinging(ringing).catch(console.error);
                return;
            }
            refresh();
        });
        return () => {
            clearInterval(timer);
            appState.remove();
        };
    }, [alarmId, occurrenceId, alarm, paused]);
}
