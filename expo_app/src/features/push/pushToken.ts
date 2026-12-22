import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { authorizedRequest } from '@/lib/api/authorizedRequest';
import { request } from '@/lib/api/request';
import type { Language } from '@/lib/i18n';
import { onBeforeLogout } from '@/features/user/api/logoutHooks';

// 마지막으로 서버에 등록한 사용자·토큰·언어. 같으면 다시 보내지 않는다.
const REGISTRATION_KEY = 'LEARNING_ALARM_PUSH_REGISTRATION_V1';

interface Registration {
    userId: string;
    token: string;
    language: Language;
}

async function readRegistration(): Promise<Registration | null> {
    try {
        const raw = await AsyncStorage.getItem(REGISTRATION_KEY);
        return raw ? (JSON.parse(raw) as Registration) : null;
    } catch {
        return null;
    }
}

// 실제 기기에서 알림 권한이 있을 때만 토큰을 받는다. 권한은 알람 예약 과정에서 묻는다.
async function expoPushToken(): Promise<string | null> {
    if (Platform.OS === 'web' || !Device.isDevice) return null;
    if (!(await Notifications.getPermissionsAsync()).granted) return null;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : {});
    return data;
}

// 이 기기로 문제 준비 완료 푸시를 받도록 서버에 알린다. 이미 같은 내용으로 등록했다면 요청하지 않는다.
export async function syncPushRegistration(userId: string, enabled: boolean, language: Language) {
    const saved = await readRegistration();
    if (!enabled) {
        if (saved?.userId === userId) await unregisterPushToken(saved.token);
        return;
    }
    const token = await expoPushToken();
    if (!token) return;
    if (saved?.userId === userId && saved.token === token && saved.language === language) return;
    await authorizedRequest('/v1/push-tokens', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, platform: Platform.OS, locale: language }),
    });
    await AsyncStorage.setItem(REGISTRATION_KEY, JSON.stringify({ userId, token, language }));
}

async function unregisterPushToken(token: string) {
    await authorizedRequest('/v1/push-tokens', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
    });
    await AsyncStorage.removeItem(REGISTRATION_KEY);
}

// 로그아웃 직전에 불린다. 실패해도 로그아웃은 막지 않는다.
async function forgetPushToken(sessionToken: string) {
    const saved = await readRegistration();
    await AsyncStorage.removeItem(REGISTRATION_KEY);
    if (!saved) return;
    try {
        await request('/v1/push-tokens', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
            body: JSON.stringify({ token: saved.token }),
        });
    } catch (error) {
        console.error(error);
    }
}

onBeforeLogout(forgetPushToken);
