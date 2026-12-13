import { View, Text, TouchableOpacity } from 'react-native';
import AuthLayout from '@/features/user/components/AuthLayout';
import InputCard from '@/features/user/components/InputCard';
import { useState } from 'react';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import { useSignup, useVerifySignupCode } from '@/features/user/hooks/useSignup';
import { useLogin } from '@/features/user/hooks/useLogin';
import { getFeatures } from '@/features/config/api/features';
import { router } from 'expo-router';
import { z } from 'zod';
import { ApiError } from '@/lib/api/request';

export default function SignupScreen() {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [passwordConfirm, setPasswordConfirm] = useState('');

    const [errorMessage, setErrorMessage] = useState('');
    const [verificationPending, setVerificationPending] = useState(false);
    const [emailVerified, setEmailVerified] = useState(false);
    const [verificationCode, setVerificationCode] = useState('');
    const [checking, setChecking] = useState(false);
    const { mutateAsync, isPending } = useSignup();
    const { mutateAsync: verifyCode, isPending: verifyPending } = useVerifySignupCode();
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
            setVerificationPending(true);
        } catch (error) {
            console.error(error);
            setErrorMessage(error instanceof ApiError && error.status === 409
                ? '이미 사용 중인 이름 또는 이메일입니다.'
                : '회원가입에 실패했습니다. 입력 내용과 서버 연결을 확인해 주세요.');
            return;
        }
    };

    const handleVerify = async () => {
        setErrorMessage('');
        try {
            await verifyCode({ email: email.trim(), code: verificationCode });
            setEmailVerified(true);
        } catch (error) {
            console.error(error);
            setErrorMessage(error instanceof ApiError && error.status === 400
                ? '인증번호가 올바르지 않거나 만료되었습니다.'
                : '이메일 인증에 실패했습니다. 잠시 후 다시 시도해 주세요.');
            return;
        }
        try {
            await loginMutate({ email: email.trim(), password });
            router.replace('/');
        } catch (error) {
            console.error(error);
            setErrorMessage('이메일 인증이 완료되었습니다. 로그인 화면에서 로그인해 주세요.');
        }
    };

    const handleResend = async () => {
        setErrorMessage('');
        try {
            await mutateAsync({ name: name.trim(), password, email: email.trim() });
        } catch (error) {
            console.error(error);
            setErrorMessage(error instanceof ApiError && error.status === 409
                ? '이미 사용 중인 이름 또는 이메일입니다.'
                : '인증번호를 다시 보내지 못했습니다. 잠시 후 다시 시도해 주세요.');
        }
    };

    return (
        <AuthLayout title='함께 시작해요' subtitle='계정을 만들고 매일의 배움을 시작해 보세요.'>
            <View className='gap-5'>
                {emailVerified ? (
                    <>
                        <Text className='text-success'>이메일 인증이 완료되었습니다.</Text>
                        <ConFirmButton size='md' onPress={() => router.replace('/user/login')} text='로그인하기' />
                    </>
                ) : verificationPending ? (
                    <>
                        <Text className='text-foreground-secondary'>
                            {email.trim()}로 보낸 인증번호를 입력해 주세요. 인증 완료 전까지 계정은 생성되지 않습니다.
                        </Text>
                        <InputCard
                            label='인증번호'
                            value={verificationCode}
                            onChangeText={(value) => setVerificationCode(value.replace(/\D/g, '').slice(0, 6))}
                            placeholder='000000'
                            keyboardType='number-pad'
                            maxLength={6}
                        />
                        {errorMessage ? <Text className='text-danger'>{errorMessage}</Text> : null}
                        <ConFirmButton
                            size='md'
                            isPending={verifyPending || loginPending}
                            disabled={verificationCode.length !== 6}
                            onPress={handleVerify}
                            text='이메일 인증하고 가입하기'
                        />
                        <TouchableOpacity disabled={isPending} onPress={handleResend} className='items-center py-2'>
                            <Text className='text-primary'>인증번호 다시 받기</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => router.replace('/user/login')} className='items-center py-2'>
                            <Text className='text-foreground-secondary'>가입 취소</Text>
                        </TouchableOpacity>
                    </>
                ) : (
                    <>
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
                        <ConFirmButton
                            size='md'
                            isPending={isPending || checking}
                            onPress={handleSignup}
                            text='인증 메일 받고 가입하기'
                        />
                        <TouchableOpacity
                            disabled={checking || isPending || loginPending}
                            onPress={() => router.replace('/user/login')}
                            className='items-center py-2'
                        >
                            <Text className='text-foreground-secondary'>
                                이미 계정이 있나요?{' '}
                                <Text className='text-primary font-semibold'>로그인</Text>
                            </Text>
                        </TouchableOpacity>
                    </>
                )}
            </View>
        </AuthLayout>
    );
}
