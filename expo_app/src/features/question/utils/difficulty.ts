import type { Translate, TranslationKey } from '@/lib/i18n';

// 서버와 저장소에는 언어 설정과 관계없이 이 한국어 값을 그대로 쓰고, 화면에서만 번역한다.
export const CUSTOM_DIFFICULTY = '커스텀';
export const DEFAULT_DIFFICULTY = '보통';
export const difficulties = ['쉬움', DEFAULT_DIFFICULTY, '어려움', CUSTOM_DIFFICULTY] as const;

const labelKeys: Record<(typeof difficulties)[number], TranslationKey> = {
    쉬움: 'difficulty.easy',
    보통: 'difficulty.normal',
    어려움: 'difficulty.hard',
    커스텀: 'difficulty.custom',
};

// 서버가 목록에 없는 난이도를 주면 그대로 보여 준다.
export function difficultyLabel(difficulty: string, t: Translate): string {
    const key = (labelKeys as Record<string, TranslationKey | undefined>)[difficulty];
    return key ? t(key) : difficulty;
}
