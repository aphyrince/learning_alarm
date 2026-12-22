import { useMemo } from 'react';
import { createTranslator, localeOf } from '@/lib/i18n';
import { useSettingStore } from './useSettingStore';

// 현재 언어의 번역 함수. 언어를 바꾸면 이 훅을 쓰는 화면이 다시 그려진다.
export function useTranslation() {
    const language = useSettingStore((state) => state.language);
    const t = useMemo(() => createTranslator(language), [language]);
    return { t, language, locale: localeOf(language) };
}
