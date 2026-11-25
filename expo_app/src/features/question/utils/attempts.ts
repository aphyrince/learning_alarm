import type QuestionAttempt from '../types/QuestionAttempt';

// 문제별로 가장 최근 풀이만 남긴다.
export function latestAttemptByQuestion(attempts: QuestionAttempt[] = []) {
    const latest = new Map<string, QuestionAttempt>();

    for (const attempt of attempts) {
        const current = latest.get(attempt.questionId);
        if (!current || attempt.solvedAt > current.solvedAt) latest.set(attempt.questionId, attempt);
    }

    return latest;
}

export const formatDateTime = (date: Date) =>
    date.toLocaleString('ko-KR', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });

export function formatSolveTime(seconds: number) {
    const total = Math.round(seconds);
    return total < 60 ? `${total}초` : `${Math.floor(total / 60)}분 ${total % 60}초`;
}
