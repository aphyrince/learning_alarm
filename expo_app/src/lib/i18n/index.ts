import en from './locales/en';
import ja from './locales/ja';
import ko, { type TranslationKey } from './locales/ko';

const dictionaries = { ko, en, ja };

export type Language = keyof typeof dictionaries;
export type { TranslationKey };
export type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

// 설정 화면에 보여 줄 언어 목록. 이름은 항상 그 언어로 적는다.
// 언어를 추가하려면 locales에 사전을 만들고 dictionaries, languages, locales에 등록한다.
export const languages: { value: Language; label: string }[] = [
    { value: 'ko', label: '한국어' },
    { value: 'en', label: 'English' },
    { value: 'ja', label: '日本語' },
];

const locales: Record<Language, string> = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP' };

export const localeOf = (language: Language) => locales[language];

export function createTranslator(language: Language): Translate {
    const dictionary: Record<TranslationKey, string> = dictionaries[language];
    return (key, params = {}) =>
        dictionary[key].replace(/\{(\w+)\}/g, (placeholder, name: string) =>
            String(params[name] ?? placeholder),
        );
}

let activeTranslator = createTranslator('ko');

export function setActiveLanguage(language: Language) {
    activeTranslator = createTranslator(language);
}

// 알림 예약이나 오류 메시지처럼 React 밖에서 쓴다. 컴포넌트에서는 useTranslation을 쓴다.
export const t: Translate = (key, params) => activeTranslator(key, params);
