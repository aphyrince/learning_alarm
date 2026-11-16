import { View } from 'react-native';
import PageLayout from '@/shared/PageLayout';
import HorizonLine from '@/shared/HorizonLine';
import SettingCard from '@/features/settings/components/SettingCard';
import UserCard from '@/features/user/components/UserCard';
import MyCoinCard from '@/features/coin/components/MyCoinCard';

export default function SettingScreen() {
    return (
        <PageLayout>
            <View className='bg-surface p-4 mt-4 rounded-2xl gap-4'>
                <UserCard />
                <HorizonLine />
                <MyCoinCard />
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
