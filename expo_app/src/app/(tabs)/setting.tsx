import { ScrollView, TouchableOpacity, View } from 'react-native';
import PageLayout from '@/shared/PageLayout';
import HorizonLine from '@/shared/HorizonLine';
import SettingCard from '@/features/settings/components/SettingCard';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import UserCard from '@/features/user/components/UserCard';
import MyCoinCard from '@/features/coin/components/MyCoinCard';
import ProfileInfo from '@/features/user/components/ProfileInfo';
import AccountActions from '@/features/user/components/AccountActions';
import { useUser } from '@/features/user/hooks/useUser';
import { useInbox } from '@/features/inbox/hooks/useInbox';
import { useTabBarInset } from '@/shared/useTabBarInset';
import Text from '@/shared/Text';
import { Bell } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { router } from 'expo-router';

export default function SettingScreen() {
    const { t } = useTranslation();
    const bottomInset = useTabBarInset();
    const loggedIn = !!useUser().data;
    const { unreadCount } = useInbox();

    const foreground = useUnstableNativeVariable('--color-foreground');

    return (
        <PageLayout>
            <ScrollView
                contentInsetAdjustmentBehavior='automatic'
                contentContainerClassName='gap-4'
                contentContainerStyle={{ paddingBottom: bottomInset }}
            >
                <View className='flex-row justify-end'>
                    <TouchableOpacity
                        className='relative items-center justify-center size-14 bg-surface rounded-full'
                        onPress={() => router.push('/setting/notifications')}
                    >
                        <Bell color={foreground} />
                        {unreadCount > 0 && (
                            <View className='absolute -bottom-2 -right-2 mr-2 min-w-6 h-6 px-2 rounded-full bg-danger items-center justify-center '>
                                <Text className='text-white text-xs font-bold'>
                                    {unreadCount > 99 ? '99+' : unreadCount}
                                </Text>
                            </View>
                        )}
                    </TouchableOpacity>
                </View>
                <View className='bg-surface p-4 rounded-2xl gap-4'>
                    <UserCard />
                    {loggedIn && (
                        <>
                            <HorizonLine />
                            <ProfileInfo />
                        </>
                    )}
                    <HorizonLine />
                    <MyCoinCard />
                </View>
                <View className='px-2'>
                    <SettingCard text={t('setting.charge')} uri='/coin/charge' />
                    <HorizonLine />

                    <SettingCard text={t('setting.app')} uri='/setting/app' />
                    <HorizonLine />
                    <SettingCard text={t('setting.notice')} uri='/setting/notice' />
                    <HorizonLine />
                    <SettingCard text={t('setting.info')} uri='/setting/info' />
                    <HorizonLine />
                </View>
                <View className='px-2 pt-4'>
                    <AccountActions />
                </View>
            </ScrollView>
        </PageLayout>
    );
}
