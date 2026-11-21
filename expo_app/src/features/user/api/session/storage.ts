import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { userCacheStorageKey } from '../../queries/user.keys';

const sessionKey = 'user_session';
let webSession: string | null = null;

function requireBrowser(): void {
    if (typeof window === 'undefined') {
        throw new Error('웹 세션은 브라우저에서만 사용할 수 있습니다.');
    }
}

export async function readStoredSession(): Promise<string | null> {
    if (Platform.OS === 'web') {
        requireBrowser();
        return webSession;
    }
    return SecureStore.getItemAsync(sessionKey);
}

export async function writeStoredSession(value: string): Promise<void> {
    if (Platform.OS === 'web') {
        requireBrowser();
        webSession = value;
    } else {
        await SecureStore.setItemAsync(sessionKey, value);
    }
}

export async function removeStoredSession(): Promise<void> {
    if (Platform.OS === 'web') {
        requireBrowser();
        webSession = null;
    } else {
        await SecureStore.deleteItemAsync(sessionKey);
    }
}

export async function readStoredProfile(): Promise<string | null> {
    return Platform.OS === 'web' ? null : SecureStore.getItemAsync(userCacheStorageKey);
}

export async function writeStoredProfile(value: string): Promise<void> {
    if (Platform.OS !== 'web') await SecureStore.setItemAsync(userCacheStorageKey, value);
}

export async function removeStoredProfile(): Promise<void> {
    if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(userCacheStorageKey);
}
