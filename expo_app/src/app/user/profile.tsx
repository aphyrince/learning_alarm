import { Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import PageLayout from '@/shared/PageLayout';
import PageHeader from '@/shared/PageHeader';
import { useUser } from '@/features/user/hooks/useUser';
import cn from '@/lib/utils/cn';

export default function ProfileScreen() {
    const user = useUser().data;

    if (!user) {
        router.replace('/user/login');
    }

    return (
        <PageLayout>
            <PageHeader text='프로필' />
            <View className='flex-1 p-4'>
                <View className='flex-1'>
                    <Text className='text-foreground'>{user?.name}</Text>
                    <Text className='text-foreground'>{user?.email}</Text>
                </View>

                <View className='gap-10'>
                    <TouchableOpacity className={cn('w-full p-4 rounded-full', 'bg-primary')}>
                        <Text className='text-primary-foreground text-2xl font-bold text-center'>
                            로그아웃
                        </Text>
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
