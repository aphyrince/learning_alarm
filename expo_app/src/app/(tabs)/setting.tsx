import { View, Text, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight, CircleLetterC } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { router } from 'expo-router';
import PageLayout from '@/shared/PageLayout';
import HorizonLine from '@/shared/HorizonLine';

export default function SettingScreen() {
    const primary = useUnstableNativeVariable('--color-primary');
    const secondary = useUnstableNativeVariable('--color-secondary');

    return (
        <PageLayout>
            <View className='bg-surface p-4 mt-4 rounded-2xl gap-4'>
                <TouchableOpacity
                    className='flex flex-row items-center py-4'
                    onPress={() => router.push('/user/profile')}
                >
                    <Text className='flex-1 text-foreground text-3xl'>
                        사용자 이름
                    </Text>
                    <ChevronRight size={20} color={primary} />
                </TouchableOpacity>
                <HorizonLine />
                <TouchableOpacity
                    className='flex flex-row items-center gap-2 py-2'
                    onPress={() => router.push('/coin/detail')}
                >
                    <Text className='text-foreground flex-1 text-xl'>
                        내 코인
                    </Text>
                    <CircleLetterC size={20} color={primary} />
                    <Text className='text-foreground text-xl'>300</Text>
                </TouchableOpacity>
            </View>
            <View className='px-2'>
                <TouchableOpacity
                    className='flex flex-row items-center py-6'
                    onPress={() => router.push('/coin/charge')}
                >
                    <Text className='flex-1 text-foreground text-lg'>
                        코인 충전하기
                    </Text>
                    <ChevronRight size={16} color={secondary} />
                </TouchableOpacity>
                <HorizonLine />
                <TouchableOpacity
                    className='flex flex-row items-center py-6'
                    onPress={() => router.push('/setting/ThemeSetting')}
                >
                    <Text className='flex-1 text-foreground text-lg'>
                        테마 설정
                    </Text>
                    <ChevronRight size={16} color={secondary} />
                </TouchableOpacity>
                <HorizonLine />
                <View className='flex flex-row items-center py-6'>
                    <Text className='flex-1 text-foreground text-lg'>
                        앱 설정
                    </Text>
                    <ChevronRight size={16} color={secondary} />
                </View>
                <HorizonLine />
                <View className='flex flex-row items-center py-6'>
                    <Text className='flex-1 text-foreground text-lg'>
                        공지사항
                    </Text>
                    <ChevronRight size={16} color={secondary} />
                </View>
                <HorizonLine />
                <View className='flex flex-row items-center py-6'>
                    <Text className='flex-1 text-foreground text-lg'>
                        앱 정보
                    </Text>
                    <ChevronRight size={16} color={secondary} />
                </View>
                <View className='w-full h-[1px] bg-border' />
            </View>
        </PageLayout>
    );
}
