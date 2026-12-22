import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { t } from '@/lib/i18n';
import type { QuestionPreparation } from '@/features/question/api/recommendations';
import { useSettingStore } from '@/features/settings/hooks/useSettingStore';
import type Alarm from '../types/Alarm';
import { formatTime } from '../utils/time';
import { claimPreparationNotice } from './preparationNotices';

const CHANNEL_ID = 'info';

// 새 문제를 요청했거나 준비 중인 것을 본 알람. 준비가 끝나는 순간에만 알리고, 이미 준비돼 있던 문제는 알리지 않는다.
const preparing = new Set<string>();
const keyOf = (userId: string, alarmId: string) => `${userId}:${alarmId}`;

export function markPreparing(userId: string, alarmId: string) {
    preparing.add(keyOf(userId, alarmId));
}

let channelReady: Promise<void> | null = null;
export function ensureInfoChannel() {
    if (Platform.OS !== 'android') return Promise.resolve();
    channelReady ??= Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: t('notify.channel'),
        importance: Notifications.AndroidImportance.DEFAULT,
    }).then(() => undefined);
    return channelReady;
}

// 알람 알림과 섞이지 않도록 알람 ID를 data에 넣지 않고 식별자에 ':'를 쓰지 않는다.
export async function presentInfoNotification(
    identifier: string,
    title: string,
    body: string,
    data: Record<string, string> = {},
) {
    if (!useSettingStore.getState().notificationsEnabled) return;
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return;
    await ensureInfoChannel();
    await Notifications.scheduleNotificationAsync({
        identifier,
        content: { title, body, data, sound: false },
        trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
    });
}

// 문제 준비 상태를 받을 때마다 부른다. 준비 중이던 문제가 준비 완료로 바뀌면 알림을 띄운다.
export function handlePreparationStatus(
    userId: string,
    alarm: Alarm | undefined,
    preparation: QuestionPreparation | null,
) {
    if (!alarm) return;
    const key = keyOf(userId, alarm.id);
    if (preparation?.status === 'pending') {
        preparing.add(key);
        return;
    }
    if (preparation?.status !== 'ready') {
        if (preparation?.status === 'failed' || preparation?.status === 'cancelled')
            preparing.delete(key);
        return;
    }
    if (!preparing.has(key)) return;
    preparing.delete(key);
    if (!claimPreparationNotice(preparation.preparationId)) return;
    const { period, text } = formatTime(alarm.time, t);
    void presentInfoNotification(
        `prepared-${preparation.preparationId}`,
        t('notify.preparedTitle'),
        t('notify.preparedBody', {
            name: alarm.memo || t('alarm.defaultName'),
            time: `${period} ${text}`,
        }),
        { type: 'preparation_ready' },
    ).catch(console.error);
}
