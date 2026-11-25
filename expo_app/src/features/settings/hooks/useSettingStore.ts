import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { deviceStorage } from '@/lib/storage/deviceStorage';

interface SettingState {
    userId: string | null;
    theme: 'system' | 'dark' | 'light';
    fontSize: 'medium' | 'large';
    language: 'ko';
}

const initialState: SettingState = {
    userId: null,
    theme: 'system',
    fontSize: 'medium',
    language: 'ko',
};

// 서버와 동기화하지 않고 기기에만 저장한다.
export const useSettingStore = create<SettingState>()(
    persist(() => initialState, {
        name: 'LEARNING_ALARM_SETTINGS',
        version: 1,
        storage: deviceStorage,
    }),
);

export function setTheme(theme: SettingState['theme']) {
    useSettingStore.setState({ theme });
}

export function setFontSize(fontSize: SettingState['fontSize']) {
    useSettingStore.setState({ fontSize });
}

export function setLanguage(language: SettingState['language']) {
    useSettingStore.setState({ language });
}

export function resetSettings() {
    useSettingStore.setState(initialState);
}
