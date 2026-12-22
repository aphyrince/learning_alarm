import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { SafeAreaView } from 'react-native-screens/experimental';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import PressableScale from '@/shared/PressableScale';

export default function CreateAlarmBtn() {
    const { t } = useTranslation();
    const primaryForeground = useUnstableNativeVariable('--color-primary-foreground');

    // iOS는 화면이 네이티브 탭 바 뒤까지 이어지므로 탭 바 높이만큼 버튼을 올린다.
    return (
        <SafeAreaView
            edges={{ bottom: true }}
            style={StyleSheet.absoluteFill}
            pointerEvents='box-none'
        >
            <View className='flex-1 items-end justify-end p-4' pointerEvents='box-none'>
                <PressableScale
                    className='bg-primary size-16 rounded-full items-center justify-center'
                    accessibilityLabel={t('alarm.create')}
                    onPress={() => router.push('/alarm/create')}
                >
                    <Plus size={28} color={primaryForeground} strokeWidth={3} />
                </PressableScale>
            </View>
        </SafeAreaView>
    );
}
