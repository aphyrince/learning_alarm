import type Alarm from '../types/Alarm';
import type { AlarmSoundType } from '../types/Alarm';

export interface SoundSettings {
    soundType: AlarmSoundType;
    soundVolume: number;
    vibrationStrength: number;
}

// 이전 버전에서 저장한 알람에는 소리·진동 설정이 없을 수 있다.
export const defaultSoundSettings: SoundSettings = {
    soundType: 'alarm',
    soundVolume: 100,
    vibrationStrength: 100,
};

export function soundSettingsOf(alarm?: Partial<Pick<Alarm, keyof SoundSettings>>): SoundSettings {
    return {
        soundType: alarm?.soundType ?? defaultSoundSettings.soundType,
        soundVolume: alarm?.soundVolume ?? defaultSoundSettings.soundVolume,
        vibrationStrength: alarm?.vibrationStrength ?? defaultSoundSettings.vibrationStrength,
    };
}
