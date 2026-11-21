import ConFirmButton from '@/features/user/components/ConFirmButton';
import InputCard from '@/features/user/components/InputCard';
import { useLogin } from '@/features/user/hooks/useLogin';
import PageHeader from '@/shared/PageHeader';
import PageLayout from '@/shared/PageLayout';
import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';

export default function LoginScreen() {
    const [name, setName] = useState('');
    const [password, setPassword] = useState('');

    const { mutateAsync: loginMutate, isPending, isError } = useLogin();

    const handleLogin = useCallback(async () => {
        try {
            await loginMutate({ name, password });

            router.back();
        } catch (error) {
            console.error(error);
        }
    }, []);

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

                {isError && <Text className='text-danger'>로그인 실패</Text>}

                <View className='flex-row justify-center gap-20'>
                    <TouchableOpacity onPress={() => router.push('/user/signup')}>
                        <Text className='text-primary'>회원가입</Text>
                    </TouchableOpacity>

                    <TouchableOpacity>
                        <Text className='text-foreground'>id or 비밀번호 까먹음</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </PageLayout>
    );
}
