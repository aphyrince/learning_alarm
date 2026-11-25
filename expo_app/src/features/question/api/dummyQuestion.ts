import type Question from '../types/Question';

interface Template {
    question: string;
    selections: string[];
    answer: string;
    explanation: string;
}

// 서버에 문제 생성 API가 생기기 전까지 사용하는 더미 문제.
// 학습 주제와 무관한 일반 문제이며, 주제는 요청한 값으로 채워 돌려준다.
const bank: Record<string, Template[]> = {
    쉬움: [
        {
            question: '12 + 15는 얼마인가요?',
            selections: ['25', '26', '27', '28'],
            answer: '27',
            explanation: '12 + 15 = 27 입니다.',
        },
        {
            question: '다음 중 과일이 아닌 것은?',
            selections: ['사과', '당근', '포도', '귤'],
            answer: '당근',
            explanation: '당근은 채소입니다.',
        },
    ],
    보통: [
        {
            question: '17 × 6은 얼마인가요?',
            selections: ['92', '96', '102', '106'],
            answer: '102',
            explanation: '17 × 6 = 102 입니다.',
        },
        {
            question: '대한민국의 수도는 어디인가요?',
            selections: ['부산', '인천', '서울', '대전'],
            answer: '서울',
            explanation: '대한민국의 수도는 서울입니다.',
        },
    ],
    어려움: [
        {
            question: '2의 10제곱(2^10)은 얼마인가요?',
            selections: ['512', '1000', '1024', '2048'],
            answer: '1024',
            explanation: '2^10 = 1024 입니다.',
        },
        {
            question: '다음 중 소수(prime number)는?',
            selections: ['51', '57', '91', '97'],
            answer: '97',
            explanation: '51=3×17, 57=3×19, 91=7×13 이므로 소수는 97입니다.',
        },
    ],
};

const shuffle = <T,>(items: T[]) => [...items].sort(() => Math.random() - 0.5);

// 네트워크 요청처럼 보이도록 짧게 지연시킨다.
export async function requestQuestion(studyPrompt: string, difficulty: string): Promise<Question> {
    await new Promise((resolve) => setTimeout(resolve, 600));

    const templates = bank[difficulty] ?? bank['보통'];
    const template = templates[Math.floor(Math.random() * templates.length)];

    return {
        id: `dummy-${Date.now()}`,
        topic: studyPrompt,
        prompt: studyPrompt,
        question: template.question,
        selections: shuffle(template.selections),
        answer: template.answer,
        explanation: template.explanation,
        difficulty,
        createdAt: new Date(),
    };
}
