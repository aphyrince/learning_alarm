import PageHeader from '@/shared/PageHeader';
import PageLayout from '@/shared/PageLayout';
import OptionRow from '@/features/settings/components/OptionRow';
import { setTheme, useSettingStore } from '@/features/settings/hooks/useSettingStore';

const options = [
    { value: 'system', label: '시스템 모드' },
    { value: 'light', label: '라이트 모드' },
    { value: 'dark', label: '다크 모드' },
] as const;

export default function ThemeSetting() {
    const theme = useSettingStore((s) => s.theme);

    return (
        <PageLayout>
            <PageHeader text='테마 설정' />
            {options.map((option) => (
                <OptionRow
                    key={option.value}
                    label={option.label}
                    selected={theme === option.value}
                    onPress={() => setTheme(option.value)}
                />
            ))}
        </PageLayout>
    );
}
