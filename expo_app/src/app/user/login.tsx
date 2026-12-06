import ConFirmButton from '@/features/user/components/ConFirmButton';
import SocialLoginButtons from '@/features/user/components/SocialLoginButtons';
import InputCard from '@/features/user/components/InputCard';
import { useLogin } from '@/features/user/hooks/useLogin';
import PageHeader from '@/shared/PageHeader';
import PageLayout from '@/shared/PageLayout';
import { router } from 'expo-router';
import { useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { ApiError } from '@/lib/api/request';

export default function LoginScreen() {
    const [name, setName] = useState('');
    const [password, setPassword] = useState('');

    const [errorMessage, setErrorMessage] = useState('');
    const { mutateAsync: loginMutate, isPending } = useLogin();

    const handleLogin = async () => {
        setErrorMessage('');
        if (!name.trim() || !password) {
            setErrorMessage('이름과 비밀번호를 입력해 주세요.');
            return;
        }
        try {
            await loginMutate({ name: name.trim(), password });

            router.back();
        } catch (error) {
            console.error(error);
            setErrorMessage(error instanceof ApiError && error.status === 401
                ? '이름 또는 비밀번호가 올바르지 않습니다.'
                : '로그인에 실패했습니다. 서버 연결과 입력 내용을 확인해 주세요.');
        }
    };

    return (
        <PageLayout>
            <PageHeader text='로그인' />
            <View className='gap-10'>
                <InputCard
                    label='이름'
                    value={name}
                    onChangeText={setName}
                    placeholder='이름을 입력하세요.'
                />
                <InputCard
                    label='비밀번호'
                    value={password}
                    onChangeText={setPassword}
                    placeholder='비밀번호를 입력하세요.'
                    secure
                />
                <ConFirmButton isPending={isPending} text='Log in' onPress={handleLogin} />

                {errorMessage ? <Text className='text-danger'>{errorMessage}</Text> : null}

                <View className='flex-row justify-center gap-20'>
                    <TouchableOpacity onPress={() => router.push('/user/signup')}>
                        <Text className='text-primary'>회원가입</Text>
                    </TouchableOpacity>

                    <TouchableOpacity disabled accessibilityState={{ disabled: true }}>
                        <Text className='text-foreground-secondary'>계정 찾기 준비 중</Text>
                    </TouchableOpacity>
                </View>

                <SocialLoginButtons onSuccess={() => router.back()} />
            </View>
        </PageLayout>
    );
}
