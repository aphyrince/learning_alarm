import { Text, View } from 'react-native';
import ThemedSwitch from '@/shared/ThemedSwitch';
import PageHeader from '@/shared/PageHeader';
import PageLayout from '@/shared/PageLayout';
import HorizonLine from '@/shared/HorizonLine';
import OptionRow from '@/features/settings/components/OptionRow';
import {
    setFontSize,
    setLanguage,
    setNotificationsEnabled,
    useSettingStore,
} from '@/features/settings/hooks/useSettingStore';

export default function AppSettingScreen() {
    const fontSize = useSettingStore((s) => s.fontSize);
    const language = useSettingStore((s) => s.language);
    const notificationsEnabled = useSettingStore((s) => s.notificationsEnabled);

    return (
        <PageLayout>
            <PageHeader text='앱 설정' />

            <Text className='text-foreground-secondary px-4'>폰트 크기</Text>
            <OptionRow
                label='보통'
                selected={fontSize === 'medium'}
                onPress={() => setFontSize('medium')}
            />
            <OptionRow
                label='크게'
                selected={fontSize === 'large'}
                onPress={() => setFontSize('large')}
            />
            <HorizonLine />

            <Text className='text-foreground-secondary px-4'>언어 설정</Text>
            <OptionRow
                label='한국어'
                selected={language === 'ko'}
                onPress={() => setLanguage('ko')}
            />
            <HorizonLine />

            <View className='flex flex-row p-4 items-center'>
                <Text className='text-foreground flex-1 text-2xl'>알림</Text>
                <ThemedSwitch value={notificationsEnabled} onValueChange={setNotificationsEnabled} />
            </View>
        </PageLayout>
    );
}
