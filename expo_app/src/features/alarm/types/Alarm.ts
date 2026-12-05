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
    prepareTiming?: PrepareTiming; // 문제 준비 시점. 없으면 'after_solve'
    prepareHoursBefore?: number; // 'before_alarm'일 때 알람 몇 시간 전에 준비할지 (1 이상)
}

export type PrepareTiming = 'after_solve' | 'before_alarm' | 'none';
