export interface ArithmeticProblem {
    expression: string;
    answer: number;
}

const randomBetween = (min: number, max: number) =>
    min + Math.floor(Math.random() * (max - min + 1));

// 네트워크나 코인이 없어도 풀 수 있도록 기기에서 만드는 계산 문제. 예: 17 × 6 + 28
export function createArithmeticProblem(): ArithmeticProblem {
    const [a, b, c] = [randomBetween(12, 29), randomBetween(3, 9), randomBetween(11, 49)];
    return { expression: `${a} × ${b} + ${c}`, answer: a * b + c };
}
