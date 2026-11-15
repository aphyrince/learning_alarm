export default interface AlarmHistory {
    id: string;
    alarmId: string;
    userId: string;
    questionId: string;
    result: string; // 정답, 코인사용, 기타종료
    startedAt: Date; // 알람 시작 시간
    completedAt: Date; // 알람 종료 시간
}
