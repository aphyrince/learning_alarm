import PageLayout from '@/shared/PageLayout';
import Segments from '@/shared/Segments';
import { setTheme, useSettingStore } from '@/features/settings/hooks/useSettingStore';
import { useTranslation } from '@/features/settings/hooks/useTranslation';

const themes = ['system', 'light', 'dark'] as const;

export default function ThemeSetting() {
    const { t } = useTranslation();
    const theme = useSettingStore((s) => s.theme);

    return (
        <PageLayout title={t('setting.theme')}>
            <Segments
                label={t('setting.theme')}
                value={theme}
                options={themes.map((value) => ({ value, label: t(`setting.theme.${value}`) }))}
                onChange={setTheme}
            />
        </PageLayout>
    );
}
