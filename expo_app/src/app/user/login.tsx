import PageHeader from '@/shared/PageHeader';
import PageLayout from '@/shared/PageLayout';
import { View, Text } from 'react-native';

export default function LoginScreen() {
    return (
        <PageLayout>
            <PageHeader text='로그인' />
            <Text className='text-foreground'>id 입력</Text>
            <Text className='text-foreground'>비밀번호 입력</Text>
            <Text className='text-foreground'>회원가입</Text>
            <Text className='text-foreground'>id or 비밀번호 까먹음</Text>
        </PageLayout>
    );
}
