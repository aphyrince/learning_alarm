export default interface QuestionAttempt {
    id: string;
    userId: string;
    questionId: string;
    submittedAnswer: string | null; // 제출한 답
    giveUp?: boolean;
    isCorrect: boolean; // 정답 여부
    solvedAt: Date; // 풀이 일시
    solveTime: number; // 풀이 시간(초)
    correctAnswer?: string; // 풀이 기록을 조회한 사용자에게만 반환된다.
    explanation?: string;
}
