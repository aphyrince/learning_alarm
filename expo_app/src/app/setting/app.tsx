import { View } from 'react-native';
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
import { languages } from '@/lib/i18n';

const fontSizes = ['medium', 'large'] as const;
const themes = ['system', 'light', 'dark'] as const;

export default function AppSettingScreen() {
    const { t, language } = useTranslation();
    const fontSize = useSettingStore((s) => s.fontSize);
    const theme = useSettingStore((s) => s.theme);
    const notificationsEnabled = useSettingStore((s) => s.notificationsEnabled);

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
            <View className='flex flex-row items-center justify-between'>
                <Text className='text-foreground text-lg'>{t('setting.notifications')}</Text>
                <ThemedSwitch
                    value={notificationsEnabled}
                    onValueChange={setNotificationsEnabled}
                />
            </View>
        </PageLayout>
    );
}
