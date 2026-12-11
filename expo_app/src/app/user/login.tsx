import ConFirmButton from '@/features/user/components/ConFirmButton';
import SocialLoginButtons from '@/features/user/components/SocialLoginButtons';
import InputCard from '@/features/user/components/InputCard';
import { useLogin } from '@/features/user/hooks/useLogin';
import AuthLayout from '@/features/user/components/AuthLayout';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, View, Text, TouchableOpacity } from 'react-native';
import { ApiError } from '@/lib/api/request';
import { getEmailStatus } from '@/features/user/api/emailVerification';

export default function LoginScreen() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');

    const [errorMessage, setErrorMessage] = useState('');
    const [checkingStatus, setCheckingStatus] = useState(false);
    const { mutateAsync: loginMutate, isPending } = useLogin();

    const handleLogin = async () => {
        setErrorMessage('');
        if (!email.trim() || !password) {
            setErrorMessage('이메일과 비밀번호를 입력해 주세요.');
            return;
        }
        try {
            await loginMutate({ email: email.trim(), password });
        } catch (error) {
            console.error(error);
            setErrorMessage(error instanceof ApiError && error.status === 401
                ? '이메일 또는 비밀번호가 올바르지 않습니다.'
                : '로그인에 실패했습니다. 서버 연결과 입력 내용을 확인해 주세요.');
            return;
        }
        setCheckingStatus(true);
        try {
            const status = await getEmailStatus();
            if (status.email && !status.verified) {
                router.replace('/user/verify-email?auto=1');
                return;
            }
        } catch (error) {
            console.error(error);
            Alert.alert('이메일 인증 상태 확인 실패', '로그인은 완료되었습니다. 프로필에서 인증 상태를 확인해 주세요.');
        } finally {
            setCheckingStatus(false);
        }
        router.back();
    };

    return (
        <AuthLayout title='다시 만나서 반가워요' subtitle='이메일로 로그인하고 오늘의 배움을 이어가세요.'>
            <View className='gap-5'>
                <InputCard
                    label='이메일'
                    value={email}
                    onChangeText={setEmail}
                    placeholder='example@test.com'
                    keyboardType='email-address'
                />
                <InputCard
                    label='비밀번호'
                    value={password}
                    onChangeText={setPassword}
                    placeholder='비밀번호를 입력하세요.'
                    secure
                />
                {errorMessage ? <Text className='text-danger'>{errorMessage}</Text> : null}
                <ConFirmButton size='md' isPending={isPending || checkingStatus} text='로그인' onPress={handleLogin} />

                <View className='flex-row justify-center gap-8 py-2'>
                    <TouchableOpacity onPress={() => router.push('/user/signup')}>
                        <Text className='text-primary font-semibold'>회원가입</Text>
                    </TouchableOpacity>

                    <TouchableOpacity disabled accessibilityState={{ disabled: true }}>
                        <Text className='text-foreground-secondary'>계정 찾기 준비 중</Text>
                    </TouchableOpacity>
                </View>

                <SocialLoginButtons onSuccess={() => router.back()} />
            </View>
        </AuthLayout>
    );
}
