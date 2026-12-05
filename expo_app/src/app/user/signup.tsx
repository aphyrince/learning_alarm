import { View, Text } from 'react-native';
import PageLayout from '@/shared/PageLayout';
import PageHeader from '@/shared/PageHeader';
import InputCard from '@/features/user/components/InputCard';
import { useState } from 'react';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import { useSignup } from '@/features/user/hooks/useSignup';
import { router } from 'expo-router';
import { z } from 'zod';
import { ApiError } from '@/lib/api/request';

export default function SignupScreen() {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [passwordConfirm, setPasswordConfirm] = useState('');

    const [errorMessage, setErrorMessage] = useState('');
    const { mutateAsync, isPending } = useSignup();

    const handleSignup = async () => {
        setErrorMessage('');
        const trimmedName = name.trim();
        const trimmedEmail = email.trim();
        if (!trimmedName || trimmedName.length > 64) {
            setErrorMessage('이름을 1자 이상 64자 이하로 입력해 주세요.');
            return;
        }
        if (trimmedEmail && !z.email().safeParse(trimmedEmail).success) {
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
        try {
            await mutateAsync({ name: trimmedName, password, ...(trimmedEmail ? { email: trimmedEmail } : {}) });

            router.replace('/user/login');
        } catch (error) {
            console.error(error);
            setErrorMessage(error instanceof ApiError && error.status === 409
                ? '이미 사용 중인 이름 또는 이메일입니다.'
                : '회원가입에 실패했습니다. 입력 내용과 서버 연결을 확인해 주세요.');
        }
    };

    return (
        <PageLayout>
            <PageHeader text='회원가입' />
            <View className='gap-6'>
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
                <ConFirmButton isPending={isPending} onPress={handleSignup} text='회원가입' />
            </View>
            {errorMessage ? <Text className='text-danger'>{errorMessage}</Text> : null}
        </PageLayout>
    );
}
