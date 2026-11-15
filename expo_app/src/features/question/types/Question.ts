export default interface Question {
    id: string;
    topic: string; // 문제 분야
    prompt: string; // 구체적인 학습 주제
    question: string; // 문제 내용
    selections: string[]; // 선택지
    answer: string; // 정답
    explanation: string; // 해설
    difficulty: string; // 난이도
    createdAt: Date; // 생성 일시
}
