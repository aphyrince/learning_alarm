import ConFirmButton from '@/features/user/components/ConFirmButton';
import SocialLoginButtons from '@/features/user/components/SocialLoginButtons';
import InputCard from '@/features/user/components/InputCard';
import { useLogin } from '@/features/user/hooks/useLogin';
import AuthLayout from '@/features/user/components/AuthLayout';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, View, TouchableOpacity } from 'react-native';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import { ApiError } from '@/lib/api/request';
import { getEmailStatus } from '@/features/user/api/emailVerification';
import { leaveAuth } from '@/features/user/utils/leaveAuth';
import PageLayout from '@/shared/PageLayout';
import Text from '@/shared/Text';

export default function LoginScreen() {
    const { t } = useTranslation();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');

    const [errorMessage, setErrorMessage] = useState('');
    const [checkingStatus, setCheckingStatus] = useState(false);
    const { mutateAsync: loginMutate, isPending } = useLogin();

    const handleLogin = async () => {
        setErrorMessage('');
        if (!email.trim() || !password) {
            setErrorMessage(t('login.missing'));
            return;
        }
        try {
            await loginMutate({ email: email.trim(), password });
        } catch (error) {
            console.error(error);
            setErrorMessage(
                error instanceof ApiError && error.status === 401
                    ? t('login.invalid')
                    : t('login.failed'),
            );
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
            Alert.alert(t('login.statusFailed'), t('login.statusFailedBody'));
        } finally {
            setCheckingStatus(false);
        }
        leaveAuth();
    };

    return (
        <PageLayout title={<></>}>
            <AuthLayout title={t('login.title')} subtitle={t('login.subtitle')}>
                <View className='gap-5'>
                    <InputCard
                        label={t('user.email')}
                        value={email}
                        onChangeText={setEmail}
                        placeholder='example@test.com'
                        keyboardType='email-address'
                    />
                    <InputCard
                        label={t('user.password')}
                        value={password}
                        onChangeText={setPassword}
                        placeholder={t('login.passwordPlaceholder')}
                        secure
                    />
                    {errorMessage ? <Text className='text-danger'>{errorMessage}</Text> : null}
                    <ConFirmButton
                        size='md'
                        isPending={isPending || checkingStatus}
                        text={t('user.login')}
                        onPress={handleLogin}
                    />

                    <View className='flex-row justify-center gap-8 py-2'>
                        <TouchableOpacity onPress={() => router.push('/user/signup')}>
                            <Text className='text-primary font-semibold'>{t('user.signup')}</Text>
                        </TouchableOpacity>

                        <TouchableOpacity onPress={() => router.push('/user/recovery')}>
                            <Text className='text-foreground-secondary'>
                                {t('recovery.title')}
                            </Text>
                        </TouchableOpacity>
                    </View>

                    <SocialLoginButtons onSuccess={leaveAuth} />
                </View>
            </AuthLayout>
        </PageLayout>
    );
}
