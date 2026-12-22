import { useState } from 'react';
import { FlatList, TouchableOpacity, View } from 'react-native';
import PageLayout from '@/shared/PageLayout';
import Text from '@/shared/Text';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import licenses from '@/constants/licenses.json';

// 앱이 쓰는 오픈소스 목록. 항목을 누르면 라이선스 전문을 펼친다.
// 목록은 `npm run licenses`로 만든다.
export default function LicensesScreen() {
    const { t } = useTranslation();
    const [opened, setOpened] = useState<string | null>(null);

    return (
        <PageLayout title={t('info.licenses')}>
            <FlatList
                data={licenses.packages}
                extraData={opened}
                keyExtractor={(item) => item.name}
                contentContainerClassName='gap-2 pb-16'
                renderItem={({ item }) => (
                    <TouchableOpacity
                        accessibilityRole='button'
                        accessibilityState={{ expanded: opened === item.name }}
                        className='gap-1 rounded-2xl bg-surface p-4'
                        onPress={() => setOpened(opened === item.name ? null : item.name)}
                    >
                        <Text className='text-foreground text-base font-semibold'>{item.name}</Text>
                        <Text className='text-foreground-secondary'>
                            {item.version} · {item.license}
                        </Text>
                        {opened === item.name && (
                            <View className='pt-3'>
                                <Text className='text-foreground-secondary text-xs'>
                                    {licenses.texts[item.text]}
                                </Text>
                            </View>
                        )}
                    </TouchableOpacity>
                )}
            />
        </PageLayout>
    );
}
