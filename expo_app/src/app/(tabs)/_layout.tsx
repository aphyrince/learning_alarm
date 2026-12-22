import { NativeTabs } from 'expo-router/native-tabs';
import { useUnstableNativeVariable } from 'nativewind';
import { useTranslation } from '@/features/settings/hooks/useTranslation';

// statistics는 아직 준비 중이라 탭에 넣지 않는다.
// 탭 바는 콘텐츠 위에 겹쳐 띄운다. 각 화면이 탭 바 높이만큼 스크롤 여백을 직접 둔다(useTabBarInset).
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
            <NativeTabs.Trigger name='index' disableAutomaticContentInsets>
                <NativeTabs.Trigger.Label>{t('tab.alarm')}</NativeTabs.Trigger.Label>
                <NativeTabs.Trigger.Icon
                    sf={{ default: 'alarm', selected: 'alarm.fill' }}
                    md='alarm'
                />
            </NativeTabs.Trigger>
            <NativeTabs.Trigger name='questions' disableAutomaticContentInsets>
                <NativeTabs.Trigger.Label>{t('tab.questions')}</NativeTabs.Trigger.Label>
                <NativeTabs.Trigger.Icon
                    sf={{ default: 'books.vertical', selected: 'books.vertical.fill' }}
                    md='library_books'
                />
            </NativeTabs.Trigger>
            <NativeTabs.Trigger name='setting' disableAutomaticContentInsets>
                <NativeTabs.Trigger.Label>{t('tab.setting')}</NativeTabs.Trigger.Label>
                <NativeTabs.Trigger.Icon
                    sf={{ default: 'gearshape', selected: 'gearshape.fill' }}
                    md='settings'
                />
            </NativeTabs.Trigger>
        </NativeTabs>
    );
}
