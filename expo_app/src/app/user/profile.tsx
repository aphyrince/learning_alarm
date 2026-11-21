import { Text } from 'react-native';
import { useState } from 'react';
import { router } from 'expo-router';
import PageLayout from '@/shared/PageLayout';
import PageHeader from '@/shared/PageHeader';
import { useUser } from '@/features/user/hooks/useUser';

export default function ProfileScreen() {
    const user = useUser();
    if (!user.data) {
        router.replace('/user/login');
    }

    return (
        <PageLayout>
            <PageHeader text='프로필' />
            <Text className='text-foreground'>사용자 이름</Text>
            <Text className='text-foreground'>이메일</Text>

            <Text className='text-foreground'>로그아웃</Text>
            <Text className='text-foreground'>계정 삭제</Text>
        </PageLayout>
    );
}
