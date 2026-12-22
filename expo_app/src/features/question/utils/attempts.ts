import type { Translate } from '@/lib/i18n';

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
