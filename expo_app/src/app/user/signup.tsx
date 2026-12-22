import { View, TouchableOpacity } from 'react-native';
import AuthLayout from '@/features/user/components/AuthLayout';
import InputCard from '@/features/user/components/InputCard';
import { useState } from 'react';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import { useSignup, useVerifySignupCode } from '@/features/user/hooks/useSignup';
import { useLogin } from '@/features/user/hooks/useLogin';
import { getFeatures } from '@/features/config/api/features';
import { router } from 'expo-router';
import { z } from 'zod';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import { ApiError } from '@/lib/api/request';
import { leaveAuth } from '@/features/user/utils/leaveAuth';
import PageLayout from '@/shared/PageLayout';
import Text from '@/shared/Text';

export default function SignupScreen() {
    const { t } = useTranslation();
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
            setErrorMessage(t('signup.nameInvalid'));
            return;
        }
        if (!z.email().max(254).safeParse(trimmedEmail).success) {
            setErrorMessage(t('signup.emailInvalid'));
            return;
        }
        if (password.length < 8 || password.length > 128) {
            setErrorMessage(t('signup.passwordInvalid'));
            return;
        }
        if (password !== passwordConfirm) {
            setErrorMessage(t('signup.passwordMismatch'));
            return;
        }
        setChecking(true);
        const features = await getFeatures();
        setChecking(false);
        if (!features.emailVerification.enabled) {
            setErrorMessage(t('signup.mailUnavailable'));
            return;
        }
        try {
            await mutateAsync({ name: trimmedName, password, email: trimmedEmail });
            setVerificationPending(true);
        } catch (error) {
            console.error(error);
            setErrorMessage(
                error instanceof ApiError && error.status === 409
                    ? t('user.nameOrEmailTaken')
                    : t('signup.failed'),
            );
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
            setErrorMessage(
                error instanceof ApiError && error.status === 400
                    ? t('signup.codeInvalid')
                    : t('signup.verifyFailed'),
            );
            return;
        }
        try {
            await loginMutate({ email: email.trim(), password });
            leaveAuth();
        } catch (error) {
            console.error(error);
            setErrorMessage(t('signup.loginAfterVerify'));
        }
    };

    const handleResend = async () => {
        setErrorMessage('');
        try {
            await mutateAsync({ name: name.trim(), password, email: email.trim() });
        } catch (error) {
            console.error(error);
            setErrorMessage(
                error instanceof ApiError && error.status === 409
                    ? t('user.nameOrEmailTaken')
                    : t('signup.resendFailed'),
            );
        }
    };

    return (
        <PageLayout title={<></>}>
            <AuthLayout title={t('signup.title')} subtitle={t('signup.subtitle')}>
                <View className='gap-5'>
                    {emailVerified ? (
                        <>
                            <Text className='text-success'>{t('user.verified')}</Text>
                            <ConFirmButton
                                size='md'
                                onPress={() => router.dismissTo('/user/login')}
                                text={t('signup.goLogin')}
                            />
                        </>
                    ) : verificationPending ? (
                        <>
                            <Text className='text-foreground-secondary'>
                                {t('signup.codeSent', { email: email.trim() })}
                            </Text>
                            <InputCard
                                label={t('user.code')}
                                value={verificationCode}
                                onChangeText={(value) =>
                                    setVerificationCode(value.replace(/\D/g, '').slice(0, 6))
                                }
                                placeholder='000000'
                                keyboardType='number-pad'
                                maxLength={6}
                            />
                            {errorMessage ? (
                                <Text className='text-danger'>{errorMessage}</Text>
                            ) : null}
                            <ConFirmButton
                                size='md'
                                isPending={verifyPending || loginPending}
                                disabled={verificationCode.length !== 6}
                                onPress={handleVerify}
                                text={t('signup.verify')}
                            />
                            <TouchableOpacity
                                disabled={isPending}
                                onPress={handleResend}
                                className='items-center py-2'
                            >
                                <Text className='text-primary'>{t('signup.resend')}</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={() => router.dismissTo('/user/login')}
                                className='items-center py-2'
                            >
                                <Text className='text-foreground-secondary'>
                                    {t('signup.cancel')}
                                </Text>
                            </TouchableOpacity>
                        </>
                    ) : (
                        <>
                            <InputCard
                                label={t('user.name')}
                                value={name}
                                onChangeText={setName}
                                placeholder={t('signup.namePlaceholder')}
                            />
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
                                placeholder={t('signup.passwordPlaceholder')}
                                secure
                            />
                            <InputCard
                                label={t('signup.passwordConfirm')}
                                value={passwordConfirm}
                                onChangeText={setPasswordConfirm}
                                placeholder={t('signup.passwordConfirm')}
                                secure
                            />
                            {errorMessage ? (
                                <Text className='text-danger'>{errorMessage}</Text>
                            ) : null}
                            <ConFirmButton
                                size='md'
                                isPending={isPending || checking}
                                onPress={handleSignup}
                                text={t('signup.submit')}
                            />
                            <TouchableOpacity
                                disabled={checking || isPending || loginPending}
                                onPress={() => router.dismissTo('/user/login')}
                                className='items-center py-2'
                            >
                                <Text className='text-foreground-secondary'>
                                    {t('signup.haveAccount')}{' '}
                                    <Text className='text-primary font-semibold'>
                                        {t('user.login')}
                                    </Text>
                                </Text>
                            </TouchableOpacity>
                        </>
                    )}
                </View>
            </AuthLayout>
        </PageLayout>
    );
}
