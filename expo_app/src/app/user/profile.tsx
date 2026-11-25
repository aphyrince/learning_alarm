import { useCallback, useEffect } from 'react';
import { Alert, Text, View } from 'react-native';
import { router } from 'expo-router';
import PageLayout from '@/shared/PageLayout';
import PageHeader from '@/shared/PageHeader';
import HorizonLine from '@/shared/HorizonLine';
import InfoRow from '@/shared/InfoRow';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import { useUser } from '@/features/user/hooks/useUser';
import { useLogout } from '@/features/user/hooks/useLogout';
import { useDeleteAccount } from '@/features/user/hooks/useDeleteAccount';
import { useCoinBalance } from '@/features/coin/hooks/useCoin';

export default function ProfileScreen() {
    const logout = useLogout();
    const deleteAccount = useDeleteAccount();
    const { data: user, isPending: userPending } = useUser();
    const { data: balance } = useCoinBalance();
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
            { text: '취소', style: 'cancel' },
            { text: label, style: 'destructive', onPress: () => run(action) },
        ]);

    return (
        <PageLayout>
            <PageHeader text='프로필' />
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
                        <InfoRow label='이메일' value={user.email ?? '-'} />
                        <InfoRow label='가입일' value={user.createdAt.toLocaleDateString('ko-KR')} />
                        <InfoRow label='보유 코인' value={balance === undefined ? '-' : `${balance}`} />
                        <HorizonLine />
                    </View>
                )}

                {logout.isError && <Text className='text-danger'>로그아웃에 실패했습니다.</Text>}
                {deleteAccount.isError && (
                    <Text className='text-danger'>계정 삭제에 실패했습니다.</Text>
                )}
                <View className='gap-4'>
                    <ConFirmButton
                        text='로그아웃'
                        isPending={logout.isPending}
                        disabled={busy}
                        onPress={() =>
                            confirm('로그아웃', '로그아웃 하시겠습니까?', '로그아웃', logout.mutateAsync)
                        }
                    />
                    <ConFirmButton
                        variant='danger'
                        size='md'
                        text='계정 삭제'
                        isPending={deleteAccount.isPending}
                        disabled={busy}
                        onPress={() =>
                            confirm(
                                '계정 삭제',
                                '계정과 코인 정보가 삭제되며 되돌릴 수 없습니다. 삭제하시겠습니까?',
                                '삭제',
                                deleteAccount.mutateAsync,
                            )
                        }
                    />
                </View>
            </View>
        </PageLayout>
    );
}
