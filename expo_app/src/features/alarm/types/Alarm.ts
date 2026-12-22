import type { NativeSoundType } from '../../../../modules/alarm-module/src';

export default interface Alarm {
    id: string;
    userId: string;
    time: string; // 알람 시간 (예 : 07:30)
    repeatDays: number[]; // 반복 요일
    isEnabled: boolean; // 활성화 여부
    memo?: string; // 알람 메모
    studyPrompt: string; // 학습 분야 프롬프트
    difficulty: string; // 문제 난이도
    challengePercent?: number;
    customDifficulty?: string; // difficulty가 '커스텀'일 때 사용자가 입력한 난이도 설명
    soundType?: AlarmSoundType; // 알람음 종류. iOS AlarmKit과 Android 네이티브 알람에서 적용
    soundVolume?: number; // 소리 크기 0~100. iOS는 생성 음원의 상대 크기
    vibrationStrength?: number; // 진동 세기 0~100. Android 네이티브 알람에서 적용
    prepareTiming?: PrepareTiming; // 문제 준비 시점. 없으면 'after_solve'
    prepareHoursBefore?: number; // 'before_alarm'일 때 알람 몇 시간 전에 준비할지 (1 이상)
}

export type PrepareTiming = 'after_solve' | 'before_alarm' | 'none';
export type AlarmSoundType = NativeSoundType;
