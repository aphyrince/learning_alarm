import { View, Text, TouchableOpacity } from 'react-native';
import { ChevronRight, CircleLetterC } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { router } from 'expo-router';
import PageLayout from '@/shared/PageLayout';
import HorizonLine from '@/shared/HorizonLine';
import SettingCard from '@/features/settings/components/SettingCard';
import UserCard from '@/features/user/components/UserCard';

export default function SettingScreen() {
    const primary = useUnstableNativeVariable('--color-primary');

    return (
        <PageLayout>
            <View className='bg-surface p-4 mt-4 rounded-2xl gap-4'>
                <UserCard />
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
                <SettingCard text='코인 충전하기' uri='/coin/charge' />
                <HorizonLine />
                <SettingCard text='테마 설정' uri='/setting/theme' />
                <HorizonLine />
                <SettingCard text='앱 설정' uri='/setting/app' />
                <HorizonLine />
                <SettingCard text='공지사항' uri='/setting/notice' />
                <HorizonLine />
                <SettingCard text='앱 정보' uri='/setting/info' />
                <HorizonLine />
            </View>
        </PageLayout>
    );
}
