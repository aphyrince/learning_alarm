import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import type { EventSubscription } from 'expo-modules-core';

export interface NativeAlarm {
    id: string;
    title: string;
    hour: number;
    minute: number;
    weekdays: number[];
    enabled: boolean;
    state: 'scheduled' | 'ringing' | 'stopped' | 'failed';
    pendingStop: boolean;
    soundType?: 'alarm' | 'notification' | 'ringtone'; // iOS 26+ AlarmKit과 Android 네이티브 알람에서 적용
    soundVolume?: number; // 0~100, iOS는 생성 음원의 상대 크기
    vibrationStrength?: number; // 0~100, Android에서만 적용
    registered?: boolean;
    audioError?: string;
    occurrenceId?: string;
    triggeredAt?: number;
}

export interface AlarmPermissions {
    supported: boolean;
    exactAlarm: boolean;
    notifications: boolean;
    fullScreen: boolean;
}

interface AlarmModule {
    getPermissions(): Promise<AlarmPermissions>;
    requestPermissions(): Promise<void>;
    openFullScreenSettings(): Promise<void>;
    previewSound(soundType: 'alarm' | 'notification' | 'ringtone', soundVolume: number): Promise<void>;
    scheduleAlarm(alarm: NativeAlarm): Promise<void>;
    cancelAlarm(id: string): Promise<void>;
    stopRinging(id: string): Promise<void>;
    stopOccurrence(id: string, occurrenceId: string): Promise<void>;
    acknowledgeStop(id: string): Promise<void>;
    acknowledgeOccurrence(occurrenceId: string): Promise<void>;
    getScheduledAlarms(): Promise<NativeAlarm[]>;
    getRingingAlarm(): Promise<NativeAlarm | null>;
    getRingingAlarms(): Promise<NativeAlarm[]>;
    cancelMissingAlarms(ids: string[]): Promise<void>;
    syncAlarms(alarms: NativeAlarm[]): Promise<void>;
    addListener(event: 'onAlarmStateChanged', listener: () => void): EventSubscription;
}

const module = requireOptionalNativeModule<AlarmModule>('AlarmModule');

export function usesNativeAlarm(): boolean {
    if (!module && Constants.executionEnvironment === ExecutionEnvironment.StoreClient)
        return false;
    return (
        Platform.OS === 'android' ||
        (Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) >= 26)
    );
}

export function getAlarmModule(): AlarmModule {
    if (!module) throw new Error('네이티브 알람 모듈이 없습니다. Development Build가 필요합니다.');
    return module;
}
