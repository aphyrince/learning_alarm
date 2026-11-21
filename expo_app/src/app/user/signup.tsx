import { View, Text } from 'react-native';
import PageLayout from '@/shared/PageLayout';
import PageHeader from '@/shared/PageHeader';
import InputCard from '@/features/user/components/InputCard';
import { useState } from 'react';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import { useSignup } from '@/features/user/hooks/useSignup';
import { router } from 'expo-router';

export default function SignupScreen() {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [passwordConfirm, setPasswordConfirm] = useState('');

    const { mutateAsync, isPending, isError } = useSignup();

    const handleSignup = async () => {
        try {
            await mutateAsync({ name, password, email });

            router.replace('/user/login');
        } catch (error) {
            console.error(error);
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
                />
                <InputCard
                    label='비밀번호 확인'
                    value={passwordConfirm}
                    onChangeText={setPasswordConfirm}
                    placeholder='비밀번호 확인'
                />
                <ConFirmButton isPending={isPending} onPress={handleSignup} text='회원가입' />
            </View>
            {isError && <Text className='text-danger'>회원가입 실패</Text>}
        </PageLayout>
    );
}
