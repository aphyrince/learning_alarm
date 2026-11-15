import { View, Text, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight, CircleLetterC } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { router } from 'expo-router';

export default function SettingScreen() {
    const primary = useUnstableNativeVariable('--color-primary');
    const secondary = useUnstableNativeVariable('--color-secondary');

    return (
        <SafeAreaView className='bg-background' edges={['top']}>
            <View className='w-full h-full bg-background p-4 pb-0 gap-2 overflow-auto'>
                <View className='bg-surface p-4 mt-4 rounded-2xl gap-4'>
                    <View className='flex flex-row items-center py-4'>
                        <Text className='flex-1 text-foreground text-3xl'>
                            사용자 이름
                        </Text>
                        <ChevronRight size={20} color={primary} />
                    </View>
                    <View className='w-full h-[1px] bg-secondary' />
                    <View className='flex flex-row items-center gap-2 py-2'>
                        <Text className='text-foreground flex-1 text-xl'>
                            내 코인
                        </Text>
                        <CircleLetterC size={20} color={primary} />
                        <Text className='text-foreground text-xl'>300</Text>
                    </View>
                </View>
                <View className='px-2'>
                    <View className='flex flex-row items-center py-6'>
                        <Text className='flex-1 text-foreground text-lg'>
                            코인 충전하기
                        </Text>
                        <ChevronRight size={16} color={secondary} />
                    </View>
                    <View className='w-full h-[1px] bg-border' />
                    <TouchableOpacity
                        className='flex flex-row items-center py-6'
                        onPress={() => router.push('/setting/ThemeSetting')}
                    >
                        <Text className='flex-1 text-foreground text-lg'>
                            테마 설정
                        </Text>
                        <ChevronRight size={16} color={secondary} />
                    </TouchableOpacity>
                    <View className='w-full h-[1px] bg-border' />
                    <View className='flex flex-row items-center py-6'>
                        <Text className='flex-1 text-foreground text-lg'>
                            앱 설정
                        </Text>
                        <ChevronRight size={16} color={secondary} />
                    </View>
                    <View className='w-full h-[1px] bg-border' />
                    <View className='flex flex-row items-center py-6'>
                        <Text className='flex-1 text-foreground text-lg'>
                            공지사항
                        </Text>
                        <ChevronRight size={16} color={secondary} />
                    </View>
                    <View className='w-full h-[1px] bg-border' />
                    <View className='flex flex-row items-center py-6'>
                        <Text className='flex-1 text-foreground text-lg'>
                            앱 정보
                        </Text>
                        <ChevronRight size={16} color={secondary} />
                    </View>
                    <View className='w-full h-[1px] bg-border' />
                </View>
            </View>
        </SafeAreaView>
    );
}
