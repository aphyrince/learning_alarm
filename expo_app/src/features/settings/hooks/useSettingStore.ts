import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { deviceStorage } from '@/lib/storage/deviceStorage';

interface SettingState {
    userId: string | null;
    theme: 'system' | 'dark' | 'light';
    fontSize: 'medium' | 'large';
    language: 'ko';
    // 알림 사용 여부. OS 알림 권한과 연결되기 전까지는 사용자의 선택만 저장한다.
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
