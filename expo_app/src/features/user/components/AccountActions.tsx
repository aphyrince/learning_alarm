import { useCallback } from 'react';
import { Alert, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import { useUser } from '../hooks/useUser';
import { useLogout } from '../hooks/useLogout';
import { useDeleteAccount } from '../hooks/useDeleteAccount';
import ConFirmButton from './ConFirmButton';
import Text from '@/shared/Text';

// 설정 화면 하단의 로그아웃·회원 탈퇴 버튼. 로그인했을 때만 보여 준다.
// 성공하면 사용자 정보가 사라져 설정 화면은 로그인 안내로 바뀌고, 로그인 화면을 띄운다.
export default function AccountActions() {
    const { t } = useTranslation();
    const { data: user } = useUser();
    const logout = useLogout();
    const deleteAccount = useDeleteAccount();
    const busy = logout.isPending || deleteAccount.isPending;

    const run = useCallback(async (action: () => Promise<unknown>) => {
        try {
            await action();
            router.push('/user/login');
        } catch (error) {
            console.error(error);
        }
    }, []);

    if (!user) return null;

    const confirm = (
        title: string,
        message: string,
        label: string,
        action: () => Promise<unknown>,
    ) =>
        Alert.alert(title, message, [
            { text: t('common.cancel'), style: 'cancel' },
            { text: label, style: 'destructive', onPress: () => void run(action) },
        ]);

    return (
        <View className='gap-4'>
            {logout.isError && <Text className='text-danger'>{t('profile.logoutFailed')}</Text>}
            {deleteAccount.isError && (
                <Text className='text-danger'>{t('profile.deleteFailed')}</Text>
            )}
            <ConFirmButton
                text={t('user.logout')}
                variant='outline'
                size='md'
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
    );
}
