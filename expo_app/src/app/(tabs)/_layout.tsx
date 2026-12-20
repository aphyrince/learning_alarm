import { NativeTabs } from 'expo-router/native-tabs';
import { useUnstableNativeVariable } from 'nativewind';
import { useTranslation } from '@/features/settings/hooks/useTranslation';

// statistics는 아직 준비 중이라 탭에 넣지 않는다.
export default function TabLayout() {
    const { t } = useTranslation();
    const background = useUnstableNativeVariable('--color-background');
    const surface = useUnstableNativeVariable('--color-surface');
    const primary = useUnstableNativeVariable('--color-primary');
    const inactive = useUnstableNativeVariable('--color-foreground-secondary');

    return (
        <NativeTabs
            backgroundColor={background}
            indicatorColor={surface}
            tintColor={primary}
            iconColor={{ default: inactive, selected: primary }}
            labelStyle={{ default: { color: inactive }, selected: { color: primary } }}
        >
            <NativeTabs.Trigger name='index'>
                <NativeTabs.Trigger.Label>{t('tab.alarm')}</NativeTabs.Trigger.Label>
                <NativeTabs.Trigger.Icon
                    sf={{ default: 'alarm', selected: 'alarm.fill' }}
                    md='alarm'
                />
            </NativeTabs.Trigger>
            <NativeTabs.Trigger name='questions'>
                <NativeTabs.Trigger.Label>{t('tab.questions')}</NativeTabs.Trigger.Label>
                <NativeTabs.Trigger.Icon
                    sf={{ default: 'books.vertical', selected: 'books.vertical.fill' }}
                    md='library_books'
                />
            </NativeTabs.Trigger>
            <NativeTabs.Trigger name='setting'>
                <NativeTabs.Trigger.Label>{t('tab.setting')}</NativeTabs.Trigger.Label>
                <NativeTabs.Trigger.Icon
                    sf={{ default: 'gearshape', selected: 'gearshape.fill' }}
                    md='settings'
                />
            </NativeTabs.Trigger>
        </NativeTabs>
    );
}
