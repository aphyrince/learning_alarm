import { useLogin } from '@/features/user/hooks/useLogin';
import cn from '@/lib/utils/cn';
import PageHeader from '@/shared/PageHeader';
import PageLayout from '@/shared/PageLayout';
import { router } from 'expo-router';
import { LoaderCircle } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity } from 'react-native';

export default function LoginScreen() {
    const [name, setName] = useState('');
    const [password, setPassword] = useState('');

    const primary_foreground = useUnstableNativeVariable('--color-primary-foreground');

    const { mutateAsync: loginMutate, isPending, isError } = useLogin();

    const handleLogin = async () => {
        try {
            const user = await loginMutate({ name, password });

            console.log(user);

            router.replace('/user/profile');
        } catch (error) {
            console.error(error);
        }
    };

    return (
        <PageLayout>
            <PageHeader text='로그인' />
            <View className='gap-10'>
                <View className='gap-4'>
                    <Text className={cn('text-primary text-3xl font-light')}>이름</Text>
                    <TextInput
                        className={cn(
                            'w-full',
                            'text-[2rem] py-2 text-foreground',
                            'placeholder:text-foreground-secondary',
                            'border-b border-border',
                            'focus:border-primary',
                        )}
                        value={name}
                        onChangeText={(text) => setName(text)}
                        placeholder='이름을 입력하세요.'
                        textAlignVertical='center'
                    />
                </View>
                <View className='gap-4'>
                    <Text className={cn('text-primary text-3xl font-light')}>비밀번호</Text>
                    <TextInput
                        className={cn(
                            'w-full',
                            'text-[2rem] py-2 text-foreground',
                            'placeholder:text-foreground-secondary',
                            'border-b border-border',
                            'focus:border-primary',
                        )}
                        value={password}
                        onChangeText={(text) => setPassword(text)}
                        placeholder='비밀번호를 입력하세요.'
                        textAlignVertical='center'
                        secureTextEntry={true}
                    />
                </View>
                <TouchableOpacity
                    onPress={handleLogin}
                    className={cn(
                        // 'absolute bottom-4 left-4 right-4',
                        'items-center',
                        'p-4 rounded-full',
                        'bg-primary',
                    )}
                >
                    {isPending ? (
                        <LoaderCircle
                            size={30}
                            color={primary_foreground}
                            className='animate-spin'
                        />
                    ) : (
                        <Text className='text-3xl text-primary-foreground'>Log in</Text>
                    )}
                </TouchableOpacity>
                {isError && <Text className='text-danger'>로그인 실패</Text>}
                <TouchableOpacity>
                    <Text className='text-foreground'>회원가입</Text>
                </TouchableOpacity>
                <TouchableOpacity>
                    <Text className='text-foreground'>id or 비밀번호 까먹음</Text>
                </TouchableOpacity>
            </View>
        </PageLayout>
    );
}
