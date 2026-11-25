import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import type Alarm from '../types/Alarm';
import { nextOccurrence, parseTime } from '../utils/time';

const CHANNEL_ID = 'alarm';
const { WEEKLY, DATE } = Notifications.SchedulableTriggerInputTypes;

// 앱이 열려 있을 때도 알람이 보이고 소리가 나도록 하고, Android 알림 채널을 만든다.
export async function setupNotifications() {
    Notifications.setNotificationHandler({
        handleNotification: async () => ({
            shouldShowBanner: true,
            shouldShowList: true,
            shouldPlaySound: true,
            shouldSetBadge: false,
        }),
    });

    if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
            name: '알람',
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

// 알람 하나가 여러 요일에 걸쳐 예약되므로 "알람ID:요일"을 식별자로 쓴다.
// 한 번짜리 알람은 시간이 바뀌면 다시 예약되도록 시간을 식별자에 포함한다.
const identifierOf = (alarmId: string, suffix: number | string) => `${alarmId}:${suffix}`;
const onceIdentifierOf = (alarm: Alarm) =>
    identifierOf(alarm.id, `once-${alarm.time.replace(':', '')}`);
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
            title: alarm.memo || '학습 알람',
            body: `${alarm.studyPrompt} 문제를 풀 시간이에요!`,
            sound: true,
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

// 예약된 알림을 현재 알람 목록과 일치시킨다. 사라진 알람의 알림은 취소한다.
// 반복하지 않는 알람은 이미 예약돼 있으면 유지한다(새로 예약하면 다음 날로 밀리기 때문).
export async function syncNotifications(alarms: Alarm[]) {
    const existing = await scheduledIdentifiers();
    const enabled = alarms.filter((alarm) => alarm.isEnabled);
    const keep = new Set(
        enabled.filter((alarm) => alarm.repeatDays.length === 0).map(onceIdentifierOf),
    );

    for (const identifier of existing) {
        if (!keep.has(identifier)) await Notifications.cancelScheduledNotificationAsync(identifier);
    }

    for (const alarm of enabled) {
        if (alarm.repeatDays.length === 0 && existing.includes(onceIdentifierOf(alarm))) continue;
        await scheduleAlarm(alarm);
    }
}

export async function cancelAllAlarmNotifications() {
    for (const identifier of await scheduledIdentifiers()) {
        await Notifications.cancelScheduledNotificationAsync(identifier);
    }
}

// 앱을 켰을 때 예약돼 있지 않은 한 번짜리 알람(이미 울렸거나 지난 알람) ID 목록.
export async function findFiredOneShotAlarms(alarms: Alarm[]): Promise<string[]> {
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
