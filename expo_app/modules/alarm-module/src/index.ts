import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import type { EventSubscription } from 'expo-modules-core';

// Android의 AlarmSound.kt, iOS의 AlarmTone.swift와 같은 목록이어야 한다.
export const nativeSoundTypes = [
    'alarm',
    'notification',
    'ringtone',
    'siren',
    'digital',
    'bell',
    'marimba',
] as const;
export type NativeSoundType = (typeof nativeSoundTypes)[number];

export interface RingSettings {
    soundType: NativeSoundType;
    soundVolume: number; // 0~100, iOS는 생성 음원의 상대 크기
    vibrationStrength: number; // 0~100, 0이면 진동하지 않는다
}

// 네이티브 알림과 잠금 화면에 보여 줄 문구. 앱의 언어 설정을 따르도록 예약할 때 함께 넘긴다.
export interface NativeAlarmLabels {
    channel: string;
    ringing: string;
    audioError: string;
    solve: string;
}

export interface NativeAlarm extends RingSettings {
    id: string;
    title: string;
    hour: number;
    minute: number;
    weekdays: number[];
    labels: NativeAlarmLabels;
}

// 울렸지만 아직 문제를 풀지 않은 알람.
export interface PendingNativeAlarm extends Pick<NativeAlarm, 'id' | 'title'> {
    // ringing: 울리는 중 / stopped: iOS 시스템 알람만 멈춘 상태 / failed: 소리를 시작하지 못함
    state: 'ringing' | 'stopped' | 'failed';
    occurrenceId: string;
    triggeredAt: number;
    audioError?: string;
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
    previewSound(
        soundType: NativeSoundType,
        soundVolume: number,
        vibrationStrength: number,
    ): Promise<void>;
    // iOS 25 이하 전용. 로컬 알림에 쓸 소리 파일 이름을 돌려준다.
    prepareNotificationSound(soundType: NativeSoundType, soundVolume: number): Promise<string>;
    // 문제를 풀 때까지 울림을 유지한다. 이미 울리고 있으면 아무 일도 하지 않으므로 반복해서 불러도 된다.
    keepRinging(id: string, settings: RingSettings): Promise<void>;
    stopInAppRinging(): Promise<void>;
    // 문제를 푸는 동안 소리와 진동만 잠시 멈춘다. 다시 부르면 연장되고, 시간이 지나면 다시 울린다.
    pauseRinging(seconds: number): Promise<void>;
    resumeRinging(): Promise<void>;
    scheduleAlarm(alarm: NativeAlarm): Promise<void>;
    cancelAlarm(id: string): Promise<void>;
    // 문제를 푼 뒤에만 호출한다.
    stopOccurrence(id: string, occurrenceId: string): Promise<void>;
    acknowledgeOccurrence(occurrenceId: string): Promise<void>;
    getScheduledAlarms(): Promise<NativeAlarm[]>;
    getRingingAlarms(): Promise<PendingNativeAlarm[]>;
    cancelMissingAlarms(ids: string[]): Promise<void>;
    syncAlarms(alarms: NativeAlarm[]): Promise<void>;
    addListener(event: 'onAlarmStateChanged', listener: () => void): EventSubscription;
}

const module = requireOptionalNativeModule<AlarmModule>('AlarmModule');

// 네이티브 모듈이 포함된 빌드인지. Expo Go와 웹에는 없다.
export function hasAlarmModule(): boolean {
    return module !== null;
}

// 알람 예약을 네이티브 모듈에 맡길 수 있는지. iOS는 AlarmKit이 있는 26부터 가능하다.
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
