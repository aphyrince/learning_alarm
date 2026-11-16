import { View, Text, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import PageHeader from '@/shared/PageHeader';
import cn from '@/lib/utils/cn';
import {
    setTheme,
    useSettingStore,
} from '@/features/settings/hooks/useSettingStore';

export default function ThemeSetting() {
    const theme = useSettingStore((s) => s.theme);

    return (
        <SafeAreaView className='bg-background' edges={['top']}>
            <View className='w-full h-full bg-background p-4 pb-0 gap-2 overflow-auto'>
                <PageHeader text='테마 설정' />
                <TouchableOpacity
                    className='flex flex-row p-4 items-center'
                    onPress={() => setTheme('system')}
                >
                    <Text className='text-foreground flex-1 text-2xl'>
                        시스템 모드
                    </Text>
                    <View
                        className={cn(
                            'size-12 rounded-full border-2 border-border items-center justify-center',
                            theme === 'system' && 'bg-primary',
                        )}
                    >
                        <View className='size-6 rounded-full bg-border' />
                    </View>
                </TouchableOpacity>
                <TouchableOpacity
                    className='flex flex-row p-4 items-center'
                    onPress={() => setTheme('light')}
                >
                    <Text className='text-foreground flex-1 text-2xl'>
                        라이트 모드
                    </Text>
                    <View
                        className={cn(
                            'size-12 rounded-full border-2 border-border items-center justify-center',
                            theme === 'light' && 'bg-primary',
                        )}
                    >
                        <View className='size-6 rounded-full bg-border' />
                    </View>
                </TouchableOpacity>
                <TouchableOpacity
                    className='flex flex-row p-4 items-center'
                    onPress={() => setTheme('dark')}
                >
                    <Text className='text-foreground flex-1 text-2xl'>
                        다크 모드
                    </Text>
                    <View
                        className={cn(
                            'size-12 rounded-full border-2 border-border items-center justify-center',
                            theme === 'dark' && 'bg-primary',
                        )}
                    >
                        <View className='size-6 rounded-full bg-border' />
                    </View>
                </TouchableOpacity>
            </View>
        </SafeAreaView>
    );
}
