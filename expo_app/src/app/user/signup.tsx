import { View, Text, TouchableOpacity } from 'react-native';
import AuthLayout from '@/features/user/components/AuthLayout';
import InputCard from '@/features/user/components/InputCard';
import { useState } from 'react';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import { useSignup } from '@/features/user/hooks/useSignup';
import { useLogin } from '@/features/user/hooks/useLogin';
import { getFeatures } from '@/features/config/api/features';
import { router } from 'expo-router';
import { z } from 'zod';
import { ApiError } from '@/lib/api/request';
import { sendVerificationCode } from '@/features/user/api/emailVerification';

export default function SignupScreen() {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [passwordConfirm, setPasswordConfirm] = useState('');

    const [errorMessage, setErrorMessage] = useState('');
    const [accountCreated, setAccountCreated] = useState(false);
    const [checking, setChecking] = useState(false);
    const [sending, setSending] = useState(false);
    const { mutateAsync, isPending } = useSignup();
    const { mutateAsync: loginMutate, isPending: loginPending } = useLogin();

    const handleSignup = async () => {
        setErrorMessage('');
        const trimmedName = name.trim();
        const trimmedEmail = email.trim();
        if (!trimmedName || trimmedName.length > 64) {
            setErrorMessage('이름을 1자 이상 64자 이하로 입력해 주세요.');
            return;
        }
        if (!z.email().max(254).safeParse(trimmedEmail).success) {
            setErrorMessage('올바른 이메일 주소를 입력해 주세요.');
            return;
        }
        if (password.length < 8 || password.length > 128) {
            setErrorMessage('비밀번호는 8자 이상 128자 이하로 입력해 주세요.');
            return;
        }
        if (password !== passwordConfirm) {
            setErrorMessage('비밀번호 확인이 일치하지 않습니다.');
            return;
        }
        setChecking(true);
        const features = await getFeatures();
        setChecking(false);
        if (!features.emailVerification.enabled) {
            setErrorMessage('현재 인증 메일을 보낼 수 없습니다. 잠시 후 다시 시도해 주세요.');
            return;
        }
        try {
            await mutateAsync({ name: trimmedName, password, email: trimmedEmail });
            setAccountCreated(true);
        } catch (error) {
            console.error(error);
            setErrorMessage(error instanceof ApiError && error.status === 409
                ? '이미 사용 중인 이름 또는 이메일입니다.'
                : '회원가입에 실패했습니다. 입력 내용과 서버 연결을 확인해 주세요.');
            return;
        }

        try {
            await loginMutate({ email: trimmedEmail, password });
        } catch (error) {
            console.error(error);
            setErrorMessage('계정이 생성되었습니다. 로그인 후 프로필에서 이메일을 인증해 주세요.');
            return;
        }
        setSending(true);
        try {
            await sendVerificationCode();
            router.replace('/user/verify-email?sent=1');
        } catch (error) {
            console.error(error);
            router.replace('/user/verify-email?sendFailed=1');
        } finally {
            setSending(false);
        }
    };

    return (
        <AuthLayout title='함께 시작해요' subtitle='계정을 만들고 매일의 배움을 시작해 보세요.'>
            <View className='gap-5'>
                <InputCard
                    label='이름'
                    value={name}
                    onChangeText={setName}
                    placeholder='이름을 입력하세요.'
                />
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
                    placeholder='비밀번호 (최소 8자)'
                    secure
                />
                <InputCard
                    label='비밀번호 확인'
                    value={passwordConfirm}
                    onChangeText={setPasswordConfirm}
                    placeholder='비밀번호 확인'
                    secure
                />
                {errorMessage ? <Text className='text-danger'>{errorMessage}</Text> : null}
                {accountCreated ? (
                    <ConFirmButton size='md' isPending={loginPending || sending} onPress={() => router.replace('/user/login')} text='로그인하기' />
                ) : (
                    <ConFirmButton size='md' isPending={isPending || loginPending || checking} onPress={handleSignup} text='인증 메일 받고 가입하기' />
                )}
                <TouchableOpacity
                    disabled={checking || isPending || loginPending || sending}
                    onPress={() => router.replace('/user/login')}
                    className='items-center py-2'
                >
                    <Text className='text-foreground-secondary'>이미 계정이 있나요? <Text className='text-primary font-semibold'>로그인</Text></Text>
                </TouchableOpacity>
            </View>
        </AuthLayout>
    );
}
