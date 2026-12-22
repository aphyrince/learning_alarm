import { Alert, Linking, View } from 'react-native';
import Dropdown from '@/shared/Dropdown';
import HorizonLine from '@/shared/HorizonLine';
import PageLayout from '@/shared/PageLayout';
import Segments from '@/shared/Segments';
import ThemedSwitch from '@/shared/ThemedSwitch';
import Text from '@/shared/Text';
import {
    setFontSize,
    setLanguage,
    setNotificationsEnabled,
    setTheme,
    useSettingStore,
} from '@/features/settings/hooks/useSettingStore';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import { ensureNotificationPermission } from '@/features/alarm/notifications/scheduler';
import { languages } from '@/lib/i18n';

const fontSizes = ['medium', 'large'] as const;
const themes = ['system', 'light', 'dark'] as const;

export default function AppSettingScreen() {
    const { t, language } = useTranslation();
    const fontSize = useSettingStore((s) => s.fontSize);
    const theme = useSettingStore((s) => s.theme);
    const notificationsEnabled = useSettingStore((s) => s.notificationsEnabled);

    // 알림을 켤 때 OS 권한도 함께 확인한다. 권한이 없으면 켜도 알림이 오지 않는다.
    const handleNotifications = async (enabled: boolean) => {
        if (!enabled) {
            setNotificationsEnabled(false);
            return;
        }
        if (await ensureNotificationPermission()) {
            setNotificationsEnabled(true);
            return;
        }
        Alert.alert(t('setting.notifications.denied'), t('setting.notifications.deniedBody'), [
            { text: t('common.later'), style: 'cancel' },
            {
                text: t('common.openSettings'),
                onPress: () => void Linking.openSettings().catch(console.error),
            },
        ]);
    };

    return (
        <PageLayout title={t('setting.app')}>
            <Dropdown
                label={t('setting.language')}
                value={language}
                options={languages}
                onChange={setLanguage}
            />
            <HorizonLine />
            <Segments
                label={t('setting.theme')}
                value={theme}
                options={themes.map((value) => ({ value, label: t(`setting.theme.${value}`) }))}
                onChange={setTheme}
            />
            <HorizonLine />
            <Segments
                label={t('setting.fontSize')}
                value={fontSize}
                options={fontSizes.map((value) => ({
                    value,
                    label: t(`setting.fontSize.${value}`),
                }))}
                onChange={setFontSize}
            />
            <HorizonLine />
            <View className='flex flex-row items-center justify-between gap-4'>
                <View className='flex-1 gap-1'>
                    <Text className='text-foreground text-lg'>{t('setting.notifications')}</Text>
                    <Text className='text-foreground-secondary'>
                        {t('setting.notifications.hint')}
                    </Text>
                </View>
                <ThemedSwitch
                    value={notificationsEnabled}
                    onValueChange={(enabled) => void handleNotifications(enabled).catch(console.error)}
                />
            </View>
        </PageLayout>
    );
}
