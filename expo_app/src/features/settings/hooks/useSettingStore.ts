import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { setActiveLanguage, type Language } from '@/lib/i18n';
import { deviceStorage } from '@/lib/storage/deviceStorage';

interface SettingState {
    userId: string | null;
    theme: 'system' | 'dark' | 'light';
    fontSize: 'medium' | 'large';
    language: Language;
    // 문제 준비 완료 같은 안내 알림을 받을지. 알람은 이 값과 관계없이 울린다.
    notificationsEnabled: boolean;
}

const initialState: SettingState = {
    userId: null,
    theme: 'system',
    fontSize: 'medium',
    language: 'ko',
    notificationsEnabled: true,
};

// 서버와 동기화하지 않고 기기에만 저장한다.
export const useSettingStore = create<SettingState>()(
    persist(() => initialState, {
        name: 'LEARNING_ALARM_SETTINGS',
        version: 1,
        storage: deviceStorage,
    }),
);

// React 밖의 문구도 같은 언어를 쓰게 한다. 저장된 설정을 불러왔을 때도 호출된다.
useSettingStore.subscribe(({ language }) => setActiveLanguage(language));
setActiveLanguage(useSettingStore.getState().language);

export function setTheme(theme: SettingState['theme']) {
    useSettingStore.setState({ theme });
}

export function setFontSize(fontSize: SettingState['fontSize']) {
    useSettingStore.setState({ fontSize });
}

export function setLanguage(language: SettingState['language']) {
    useSettingStore.setState({ language });
}

export function setNotificationsEnabled(notificationsEnabled: boolean) {
    useSettingStore.setState({ notificationsEnabled });
}

export function resetSettings() {
    useSettingStore.setState(initialState);
}
