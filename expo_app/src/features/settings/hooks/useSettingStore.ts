import { useColorScheme } from 'nativewind';
import { create } from 'zustand';

interface SettingState {
    userId: string | null;
    theme: 'system' | 'dark' | 'light';
    fontSize: 'medium' | 'large';
    language: 'ko';
}

export const useSettingStore = create<SettingState>()((set) => ({
    userId: null,
    theme: 'system',
    fontSize: 'medium',
    language: 'ko',
}));

export function setTheme(theme: SettingState['theme']) {
    useColorScheme().setColorScheme(theme);
}
