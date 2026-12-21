import { ScrollView, View } from 'react-native';
import PageLayout from '@/shared/PageLayout';
import HorizonLine from '@/shared/HorizonLine';
import SettingCard from '@/features/settings/components/SettingCard';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import UserCard from '@/features/user/components/UserCard';
import MyCoinCard from '@/features/coin/components/MyCoinCard';
import { useTabBarInset } from '@/shared/useTabBarInset';

export default function SettingScreen() {
    const { t } = useTranslation();
    const bottomInset = useTabBarInset();
    return (
        <PageLayout>
            <ScrollView
                contentInsetAdjustmentBehavior='automatic'
                contentContainerClassName='gap-4'
                contentContainerStyle={{ paddingBottom: bottomInset }}
            >
                <View className='bg-surface p-4 mt-4 rounded-2xl gap-4'>
                    <UserCard />
                    <HorizonLine />
                    <MyCoinCard />
                </View>
                <View className='px-2'>
                    <SettingCard text={t('setting.charge')} uri='/coin/charge' />
                    <HorizonLine />
                    <SettingCard text={t('setting.theme')} uri='/setting/theme' />
                    <HorizonLine />
                    <SettingCard text={t('setting.app')} uri='/setting/app' />
                    <HorizonLine />
                    <SettingCard text={t('setting.notice')} uri='/setting/notice' />
                    <HorizonLine />
                    <SettingCard text={t('setting.info')} uri='/setting/info' />
                    <HorizonLine />
                </View>
            </ScrollView>
        </PageLayout>
    );
}
