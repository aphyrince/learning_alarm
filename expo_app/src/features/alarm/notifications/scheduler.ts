import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import type Alarm from '../types/Alarm';
import { nextAlarmDate, nextOccurrence, parseTime } from '../utils/time';
import { soundSettingsOf } from '../utils/sound';
import { t } from '@/lib/i18n';
import { claimPreparationNotice } from './preparationNotices';
import {
    getAlarmModule,
    hasAlarmModule,
    usesNativeAlarm,
    type NativeAlarm,
} from '../../../../modules/alarm-module/src';

const CHANNEL_ID = 'alarm';
const { WEEKLY, DATE } = Notifications.SchedulableTriggerInputTypes;

// 알람 시각 뒤로 1분 간격의 추가 알림을 제한된 횟수만큼 예약한다.
const NAG_COUNT = 9;
const NAG_INTERVAL_MS = 60 * 1000;

// 앱이 열려 있을 때도 알람이 보이고 소리가 나도록 하고, Android 알림 채널을 만든다.
export async function setupNotifications() {
    Notifications.setNotificationHandler({
        handleNotification: async (notification) => {
            // 서버가 보낸 준비 완료 푸시는 앱이 이미 같은 내용을 알렸으면 감춘다.
            const { trigger, content } = notification.request;
            const preparationId = content.data?.preparationId;
            const duplicate =
                trigger !== null && 'type' in trigger && trigger.type === 'push' &&
                content.data?.type === 'preparation_ready' &&
                typeof preparationId === 'string' &&
                !claimPreparationNotice(preparationId);
            return {
                shouldShowBanner: !duplicate,
                shouldShowList: !duplicate,
                shouldPlaySound: !duplicate,
                shouldSetBadge: false,
            };
        },
    });

    if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
            name: t('native.channel'),
            importance: Notifications.AndroidImportance.MAX,
            sound: 'default',
            vibrationPattern: [0, 500, 300, 500],
        });
    }
}

export async function ensureNotificationPermission(): Promise<boolean> {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;

    return (await Notifications.requestPermissionsAsync()).granted;
}

const titleOf = (alarm: Alarm) => alarm.memo || t('native.defaultTitle');

function toNativeAlarm(alarm: Alarm): NativeAlarm {
    const { hour, minute } = parseTime(alarm.time);
    return {
        id: alarm.id,
        title: titleOf(alarm),
        hour,
        minute,
        weekdays: [...new Set(alarm.repeatDays)],
        ...soundSettingsOf(alarm),
        labels: {
            channel: t('native.channel'),
            ringing: t('native.ringing'),
            audioError: t('native.audioError'),
            solve: t('native.solve'),
        },
    };
}

// iOS 25 이하에서는 알람별 소리를 파일로 만들어 알림에 붙인다.
async function notificationSoundOf(alarm: Alarm): Promise<string | boolean> {
    const { soundType, soundVolume } = soundSettingsOf(alarm);
    if (soundVolume === 0) return false;
    if (Platform.OS !== 'ios' || !hasAlarmModule()) return true;
    return getAlarmModule().prepareNotificationSound(soundType, soundVolume);
}

// 알람 하나가 여러 요일에 걸쳐 예약되므로 "알람ID:요일"을 식별자로 쓴다.
// 한 번짜리 알람은 시간이 바뀌면 다시 예약되도록 시간을 식별자에 포함한다.
const identifierOf = (alarmId: string, suffix: number | string) => `${alarmId}:${suffix}`;
const onceIdentifierOf = (alarm: Alarm) =>
    identifierOf(alarm.id, `once-${alarm.time.replace(':', '')}`);
const nagPrefixOf = (alarmId: string) => `${alarmId}:nag-`;

async function scheduledIdentifiers(): Promise<string[]> {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    return scheduled.map((item) => item.identifier).filter((id) => id.includes(':'));
}

async function schedule(
    alarm: Alarm,
    identifier: string,
    trigger: Notifications.SchedulableNotificationTriggerInput,
) {
    await Notifications.scheduleNotificationAsync({
        identifier,
        content: {
            title: titleOf(alarm),
            body: t('native.notificationBody', { topic: alarm.studyPrompt }),
            sound: await notificationSoundOf(alarm),
            data: { alarmId: alarm.id },
        },
        trigger,
    });
}

async function scheduleAlarm(alarm: Alarm) {
    const { hour, minute } = parseTime(alarm.time);
    const channelId = Platform.OS === 'android' ? CHANNEL_ID : undefined;

    if (alarm.repeatDays.length === 0) {
        await schedule(alarm, onceIdentifierOf(alarm), {
            type: DATE,
            date: nextOccurrence(alarm.time),
            channelId,
        });
        return;
    }

    // expo의 weekday는 1(일) ~ 7(토)이다.
    for (const day of alarm.repeatDays) {
        await schedule(alarm, identifierOf(alarm.id, day), {
            type: WEEKLY,
            weekday: day + 1,
            hour,
            minute,
            channelId,
        });
    }
}

// 기준 시각 뒤로 이어지는 알림을 예약한다. 기본값은 다음 울림 시각이다.
async function scheduleNags(
    alarm: Alarm,
    first = nextAlarmDate(alarm.time, alarm.repeatDays).getTime(),
) {
    const channelId = Platform.OS === 'android' ? CHANNEL_ID : undefined;

    for (let count = 1; count <= NAG_COUNT; count++) {
        await schedule(alarm, `${nagPrefixOf(alarm.id)}${count}`, {
            type: DATE,
            date: first + count * NAG_INTERVAL_MS,
            channelId,
        });
    }
}

// 예약된 알림을 현재 알람 목록과 일치시킨다. 사라진 알람의 알림은 취소한다.
// 반복하지 않는 알람은 이미 예약돼 있으면 유지한다(새로 예약하면 다음 날로 밀리기 때문).
export async function syncNotifications(alarms: Alarm[]) {
    if (usesNativeAlarm()) {
        const native = getAlarmModule();
        const permissions = await native.getPermissions();
        if (!permissions.supported || !permissions.exactAlarm) {
            throw new Error('정확한 알람 권한이 없습니다.');
        }
        await native.syncAlarms(alarms.filter((alarm) => alarm.isEnabled).map(toNativeAlarm));
        await cancelLegacyAlarmNotifications();
        return;
    }
    const existing = await scheduledIdentifiers();
    const enabled = alarms.filter((alarm) => alarm.isEnabled);
    const keep = new Set(
        enabled.filter((alarm) => alarm.repeatDays.length === 0).map(onceIdentifierOf),
    );

    for (const identifier of existing) {
        if (!keep.has(identifier)) await Notifications.cancelScheduledNotificationAsync(identifier);
    }

    for (const alarm of enabled) {
        if (alarm.repeatDays.length === 0 && existing.includes(onceIdentifierOf(alarm))) {
            await scheduleNags(alarm);
            continue;
        }
        await scheduleAlarm(alarm);
        await scheduleNags(alarm);
    }
}

export async function cancelMissingNativeAlarms(alarms: Alarm[]) {
    await getAlarmModule().cancelMissingAlarms(
        alarms.filter((alarm) => alarm.isEnabled).map((alarm) => alarm.id),
    );
}

// 아직 풀지 않은 알람의 이어지는 알림을 지금 이후로 미룬다.
export async function postponeNags(alarm: Alarm) {
    await scheduleNags(alarm, Date.now());
}

// 문제를 풀었을 때: 이어지는 알림과 알림창에 남은 알림을 지운다.
// 반복 알람은 다음 울림을 위해 이어지는 알림을 다시 예약한다.
export async function resetNags(alarmId: string, alarm?: Alarm) {
    for (const identifier of await scheduledIdentifiers()) {
        if (identifier.startsWith(nagPrefixOf(alarmId))) {
            await Notifications.cancelScheduledNotificationAsync(identifier);
        }
    }
    await Notifications.dismissAllNotificationsAsync();

    if (alarm?.isEnabled && alarm.repeatDays.length > 0) await scheduleNags(alarm);
}

async function cancelLegacyAlarmNotifications() {
    for (const identifier of await scheduledIdentifiers()) {
        await Notifications.cancelScheduledNotificationAsync(identifier);
    }
}

export async function cancelAllAlarmNotifications() {
    if (usesNativeAlarm()) await getAlarmModule().syncAlarms([]);
    await cancelLegacyAlarmNotifications();
}

// 앱을 켰을 때 예약돼 있지 않은 한 번짜리 알람(이미 울렸거나 지난 알람) ID 목록.
export async function findFiredOneShotAlarms(alarms: Alarm[]): Promise<string[]> {
    if (usesNativeAlarm()) return [];
    const existing = await scheduledIdentifiers();

    return alarms
        .filter(
            (alarm) =>
                alarm.isEnabled &&
                alarm.repeatDays.length === 0 &&
                !existing.includes(onceIdentifierOf(alarm)),
        )
        .map((alarm) => alarm.id);
}
