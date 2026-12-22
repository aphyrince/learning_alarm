import { useEffect, useState } from 'react';
import { TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { z } from 'zod';
import AuthLayout from '@/features/user/components/AuthLayout';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import InputCard from '@/features/user/components/InputCard';
import { useFeatures } from '@/features/config/hooks/useFeatures';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import { usePasswordReset } from '@/features/user/hooks/usePasswordReset';
import {
    cooldownSecondsLeft,
    formatCountdown,
    isCodeComplete,
    sanitizeCode,
    sendCodeErrorMessage,
    verifyCodeErrorMessage,
} from '@/features/user/emailVerificationLogic';
import PageLayout from '@/shared/PageLayout';
import Text from '@/shared/Text';

type Step = 'email' | 'reset' | 'done';

// 가입한 이메일로 인증번호를 받아 비밀번호를 새로 정한다. 로그인 아이디가 이메일이므로 이메일로만 찾는다.
export default function RecoveryScreen() {
    const { t } = useTranslation();
    const policy = useFeatures().features.emailVerification;
    const { send, reset } = usePasswordReset();

    const [step, setStep] = useState<Step>('email');
    const [email, setEmail] = useState('');
    const [code, setCode] = useState('');
    const [password, setPassword] = useState('');
    const [passwordConfirm, setPasswordConfirm] = useState('');
    const [errorMessage, setErrorMessage] = useState('');
    const [availableAt, setAvailableAt] = useState(0);
    const [now, setNow] = useState(() => Date.now());
    const secondsLeft = cooldownSecondsLeft(availableAt, now);

    useEffect(() => {
        if (secondsLeft <= 0) return;
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [secondsLeft]);

    const handleSend = async () => {
        setErrorMessage('');
        if (!z.email().max(254).safeParse(email.trim()).success) {
            setErrorMessage(t('signup.emailInvalid'));
            return;
        }
        try {
            await send.mutateAsync(email.trim());
        } catch (error) {
            console.error(error);
            setErrorMessage(sendCodeErrorMessage(error));
            return;
        }
        const current = Date.now();
        setNow(current);
        setAvailableAt(current + policy.resendCooldownSeconds * 1000);
        setCode('');
        setStep('reset');
    };

    const handleReset = async () => {
        setErrorMessage('');
        if (password.length < 8 || password.length > 128) {
            setErrorMessage(t('signup.passwordInvalid'));
            return;
        }
        if (password !== passwordConfirm) {
            setErrorMessage(t('signup.passwordMismatch'));
            return;
        }
        try {
            await reset.mutateAsync({ email: email.trim(), code, newPassword: password });
            setStep('done');
        } catch (error) {
            console.error(error);
            setErrorMessage(verifyCodeErrorMessage(error));
        }
    };

    const goLogin = () => router.dismissTo('/user/login');
    const error = errorMessage ? <Text className='text-danger'>{errorMessage}</Text> : null;

    return (
        <PageLayout title={<></>}>
            <AuthLayout title={t('recovery.title')} subtitle={t('recovery.subtitle')}>
                <View className='gap-5'>
                    {step === 'email' && (
                        <>
                            <InputCard
                                label={t('user.email')}
                                value={email}
                                onChangeText={setEmail}
                                placeholder='example@test.com'
                                keyboardType='email-address'
                            />
                            {error}
                            <ConFirmButton
                                size='md'
                                isPending={send.isPending}
                                onPress={() => void handleSend()}
                                text={t('recovery.send')}
                            />
                            <Text className='text-foreground-secondary'>
                                {t('recovery.socialHint')}
                            </Text>
                        </>
                    )}
                    {step === 'reset' && (
                        <>
                            <Text className='text-foreground-secondary'>
                                {t('recovery.codeSent', {
                                    email: email.trim(),
                                    minutes: Math.round(policy.codeTtlSeconds / 60),
                                })}
                            </Text>
                            <InputCard
                                label={t('user.code')}
                                value={code}
                                onChangeText={(text) =>
                                    setCode(sanitizeCode(text, policy.codeLength))
                                }
                                placeholder={'0'.repeat(policy.codeLength)}
                                keyboardType='number-pad'
                                maxLength={policy.codeLength}
                            />
                            <InputCard
                                label={t('recovery.newPassword')}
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
                            {error}
                            <ConFirmButton
                                size='md'
                                isPending={reset.isPending}
                                disabled={!isCodeComplete(code, policy.codeLength)}
                                onPress={() => void handleReset()}
                                text={t('recovery.submit')}
                            />
                            <TouchableOpacity
                                disabled={secondsLeft > 0 || send.isPending}
                                onPress={() => void handleSend()}
                                className='items-center py-2'
                            >
                                <Text
                                    className={
                                        secondsLeft > 0 || send.isPending
                                            ? 'text-foreground-secondary'
                                            : 'text-primary'
                                    }
                                >
                                    {secondsLeft > 0
                                        ? t('verify.resendIn', {
                                              time: formatCountdown(secondsLeft),
                                          })
                                        : t('verify.resend')}
                                </Text>
                            </TouchableOpacity>
                        </>
                    )}
                    {step === 'done' && (
                        <>
                            <Text className='text-success'>{t('recovery.done')}</Text>
                            <ConFirmButton size='md' onPress={goLogin} text={t('signup.goLogin')} />
                        </>
                    )}
                </View>
            </AuthLayout>
        </PageLayout>
    );
}
