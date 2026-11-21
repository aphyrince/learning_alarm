import { Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import PageLayout from '@/shared/PageLayout';
import PageHeader from '@/shared/PageHeader';
import { useUser } from '@/features/user/hooks/useUser';
import cn from '@/lib/utils/cn';
import { useLogout } from '@/features/user/hooks/useLogout';
import { useCallback } from 'react';
import { LoaderCircle } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';

export default function ProfileScreen() {
    const primary_foreground = useUnstableNativeVariable('--color-primary-foreground');
    const { mutateAsync: logout, isPending, isError } = useLogout();
    const user = useUser().data;

    if (!user) {
        router.replace('/user/login');
    }

    const handleLogout = useCallback(async () => {
        try {
            await logout();
            router.replace('/user/login');
        } catch (error) {
            console.error(error);
        }
    }, []);

    return (
        <PageLayout>
            <PageHeader text='프로필' />
            <View className='flex-1 p-4'>
                <View className='flex-1'>
                    <Text className='text-foreground'>{user?.name}</Text>
                    <Text className='text-foreground'>{user?.email}</Text>
                </View>

                <View className='gap-10'>
                    {isError && <Text className='text-danger'>로그아웃 실패</Text>}
                    <TouchableOpacity
                        className={cn('items-center', 'w-full p-4 rounded-full', 'bg-primary')}
                        onPress={handleLogout}
                    >
                        {isPending && (
                            <LoaderCircle
                                size={30}
                                color={primary_foreground}
                                className='animate-spin'
                            />
                        )}
                        {!isPending && (
                            <Text className='text-primary-foreground text-2xl font-bold text-center'>
                                로그아웃
                            </Text>
                        )}
                    </TouchableOpacity>
                    <TouchableOpacity
                        className={cn('w-full p-4 rounded-full border border-border')}
                    >
                        <Text className='text-primary text-center'>계정 삭제</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </PageLayout>
    );
}
