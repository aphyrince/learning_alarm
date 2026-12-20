import type { Translate } from '@/lib/i18n';
import type QuestionAttempt from '../types/QuestionAttempt';

// 문제별로 가장 최근 풀이만 남긴다.
export function latestAttemptByQuestion(attempts: QuestionAttempt[] = []) {
    const latest = new Map<string, QuestionAttempt>();

    for (const attempt of attempts) {
        const current = latest.get(attempt.questionId);
        if (!current || attempt.solvedAt > current.solvedAt)
            latest.set(attempt.questionId, attempt);
    }

    return latest;
}

export const formatDateTime = (date: Date, locale: string) =>
    date.toLocaleString(locale, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });

export function formatSolveTime(total: number, t: Translate) {
    const seconds = Math.round(total);
    return seconds < 60
        ? t('time.seconds', { seconds })
        : t('time.minutesSeconds', { minutes: Math.floor(seconds / 60), seconds: seconds % 60 });
}
