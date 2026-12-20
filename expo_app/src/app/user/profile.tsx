import { useCallback, useEffect } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import PageLayout from '@/shared/PageLayout';
import HorizonLine from '@/shared/HorizonLine';
import InfoRow from '@/shared/InfoRow';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import { useUser } from '@/features/user/hooks/useUser';
import { useLogout } from '@/features/user/hooks/useLogout';
import { useDeleteAccount } from '@/features/user/hooks/useDeleteAccount';
import { useCoinBalance } from '@/features/coin/hooks/useCoin';
import { useEmailStatus } from '@/features/user/hooks/useEmailVerification';

export default function ProfileScreen() {
    const { t, locale } = useTranslation();
    const logout = useLogout();
    const deleteAccount = useDeleteAccount();
    const { data: user, isPending: userPending } = useUser();
    const { data: balance } = useCoinBalance();
    const emailStatus = useEmailStatus(!!user?.email);
    const busy = logout.isPending || deleteAccount.isPending;

    // 렌더링 중에 이동하지 않고 effect에서 처리한다.
    useEffect(() => {
        if (!userPending && !user) router.replace('/user/login');
    }, [user, userPending]);

    const run = useCallback(async (action: () => Promise<unknown>) => {
        try {
            await action();
            router.replace('/user/login');
        } catch (error) {
            console.error(error);
        }
    }, []);

    const confirm = (title: string, message: string, label: string, action: () => Promise<unknown>) =>
        Alert.alert(title, message, [
            { text: t('common.cancel'), style: 'cancel' },
            { text: label, style: 'destructive', onPress: () => run(action) },
        ]);

    return (
        <PageLayout title={t('profile.title')}>
            <View className='flex-1 p-4 gap-6'>
                {user && (
                    <View>
                        <View className='items-center gap-2 py-4'>
                            <View className='w-20 h-20 rounded-full bg-primary items-center justify-center'>
                                <Text className='text-primary-foreground text-3xl font-bold'>
                                    {user.name.slice(0, 1)}
                                </Text>
                            </View>
                            <Text className='text-foreground text-2xl font-bold'>{user.name}</Text>
                        </View>
                        <HorizonLine />
                        <InfoRow label={t('user.email')} value={user.email ?? '-'} />
                        {user.email && emailStatus.data?.deliveryAvailable && (
                            <View className='flex flex-row items-center py-3'>
                                <Text className='text-foreground-secondary w-24'>
                                    {t('profile.emailStatus')}
                                </Text>
                                {emailStatus.data.verified ? (
                                    <Text className='text-foreground flex-1 text-lg'>
                                        {t('profile.verified')}
                                    </Text>
                                ) : (
                                    <TouchableOpacity
                                        className='flex-1'
                                        onPress={() => router.push('/user/verify-email')}
                                    >
                                        <Text className='text-primary text-lg'>{t('profile.verify')}</Text>
                                    </TouchableOpacity>
                                )}
                            </View>
                        )}
                        <InfoRow
                            label={t('profile.joinedAt')}
                            value={user.createdAt.toLocaleDateString(locale)}
                        />
                        <InfoRow label={t('profile.coins')} value={balance === undefined ? '-' : `${balance}`} />
                        <HorizonLine />
                    </View>
                )}

                {logout.isError && (
                    <Text className='text-danger'>
                        {t('profile.logoutFailed')}
                    </Text>
                )}
                {deleteAccount.isError && (
                    <Text className='text-danger'>{t('profile.deleteFailed')}</Text>
                )}
                <View className='gap-4'>
                    <ConFirmButton
                        text={t('user.logout')}
                        isPending={logout.isPending}
                        disabled={busy}
                        onPress={() =>
                            confirm(
                                t('user.logout'),
                                t('profile.logoutConfirm'),
                                t('user.logout'),
                                logout.mutateAsync,
                            )
                        }
                    />
                    <ConFirmButton
                        variant='danger'
                        size='md'
                        text={t('profile.deleteAccount')}
                        isPending={deleteAccount.isPending}
                        disabled={busy}
                        onPress={() =>
                            confirm(
                                t('profile.deleteAccount'),
                                t('profile.deleteConfirm'),
                                t('common.delete'),
                                deleteAccount.mutateAsync,
                            )
                        }
                    />
                </View>
            </View>
        </PageLayout>
    );
}
