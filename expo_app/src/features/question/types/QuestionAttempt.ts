export default interface QuestionAttempt {
    id: string;
    userId: string;
    questionId: string;
    submittedAnswer: string; // 제출한 답
    isCorrect: boolean; // 정답 여부
    solvedAt: Date; // 풀이 일시
    solveTime: number; // 풀이 시간(초)
}
