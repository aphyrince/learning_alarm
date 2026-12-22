import { useCallback, useEffect, useRef, useState } from 'react';
import { TouchableOpacity, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import PageLayout from '@/shared/PageLayout';
import Text from '@/shared/Text';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import InputCard from '@/features/user/components/InputCard';
import { useUser } from '@/features/user/hooks/useUser';
import { useEmailStatus, useEmailVerification } from '@/features/user/hooks/useEmailVerification';
import { useFeatures } from '@/features/config/hooks/useFeatures';
import { leaveAuth } from '@/features/user/utils/leaveAuth';
import {
    cooldownSecondsLeft,
    formatCountdown,
    isCodeComplete,
    isResendCooldown,
    sanitizeCode,
    sendCodeErrorMessage,
    verifyCodeErrorMessage,
} from '@/features/user/emailVerificationLogic';

export default function VerifyEmailScreen() {
    const { t } = useTranslation();
    const { auto, sent, sendFailed } = useLocalSearchParams<{
        auto?: string;
        sent?: string;
        sendFailed?: string;
    }>();
    const { features } = useFeatures();
    const policy = features.emailVerification;
    const { data: user, isPending: userPending } = useUser();
    const status = useEmailStatus(!!user);
    const { send, verify } = useEmailVerification();
    const { mutateAsync: sendMutate } = send;
    const email = status.data?.email;

    const [code, setCode] = useState('');
    const [message, setMessage] = useState(sent === '1' ? t('verify.sent') : '');
    const [errorMessage, setErrorMessage] = useState(
        sendFailed === '1' ? t('verify.sendFailed') : '',
    );
    const [availableAt, setAvailableAt] = useState(() =>
        sent === '1' ? Date.now() + policy.resendCooldownSeconds * 1000 : 0,
    );
    const [now, setNow] = useState(() => Date.now());
    const autoSent = useRef(false);
    const secondsLeft = cooldownSecondsLeft(availableAt, now);

    useEffect(() => {
        if (!userPending && !user) router.replace('/user/login');
    }, [user, userPending]);

    useEffect(() => {
        if (secondsLeft <= 0) return;
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [secondsLeft]);

    const startCooldown = useCallback(() => {
        const current = Date.now();
        setNow(current);
        setAvailableAt(current + policy.resendCooldownSeconds * 1000);
    }, [policy.resendCooldownSeconds]);

    const sendCode = useCallback(async () => {
        setErrorMessage('');
        setMessage('');
        try {
            await sendMutate();
            setMessage(t('verify.sentTo', { email: email ?? t('user.email') }));
        } catch (error) {
            console.error(error);
            setErrorMessage(sendCodeErrorMessage(error));
            if (!isResendCooldown(error)) return;
        }
        startCooldown();
    }, [sendMutate, startCooldown, email, t]);

    // 미인증 계정으로 다시 로그인하면 인증번호를 보낸다.
    const canSend = status.data?.deliveryAvailable && status.data.verified === false;
    useEffect(() => {
        if (auto !== '1' || autoSent.current || !canSend) return;
        autoSent.current = true;
        void sendCode();
    }, [auto, canSend, sendCode]);

    const handleVerify = async () => {
        setErrorMessage('');
        setMessage('');
        if (!isCodeComplete(code, policy.codeLength)) {
            setErrorMessage(t('verify.codeLength', { length: policy.codeLength }));
            return;
        }
        try {
            await verify.mutateAsync(code);
            setCode('');
        } catch (error) {
            console.error(error);
            setErrorMessage(verifyCodeErrorMessage(error));
        }
    };

    return (
        <PageLayout title={t('verify.title')}>
            <View className='gap-6'>
                {status.isPending && (
                    <Text className='text-foreground-secondary'>{t('common.loading')}</Text>
                )}
                {status.isError && <Text className='text-danger'>{t('verify.statusFailed')}</Text>}

                {status.data && !status.data.email && (
                    <Text className='text-foreground-secondary'>{t('verify.noEmail')}</Text>
                )}

                {status.data?.verified && (
                    <View className='gap-6'>
                        <Text className='text-success text-xl'>{t('user.verified')}</Text>
                        <ConFirmButton text={t('common.confirm')} onPress={leaveAuth} />
                    </View>
                )}

                {status.data && status.data.email && !status.data.verified && (
                    <View className='gap-6'>
                        {!status.data.deliveryAvailable ? (
                            <Text className='text-foreground-secondary'>
                                {t('verify.unavailable')}
                            </Text>
                        ) : (
                            <>
                                <Text className='text-foreground-secondary'>
                                    {t('verify.instruction', {
                                        email: status.data.email,
                                        length: policy.codeLength,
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
                                <ConFirmButton
                                    text={t('verify.submit')}
                                    isPending={verify.isPending}
                                    disabled={!isCodeComplete(code, policy.codeLength)}
                                    onPress={handleVerify}
                                />
                                <TouchableOpacity
                                    disabled={secondsLeft > 0 || send.isPending}
                                    onPress={sendCode}
                                    className='items-center'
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
                        <TouchableOpacity onPress={leaveAuth} className='items-center'>
                            <Text className='text-foreground-secondary'>{t('verify.later')}</Text>
                        </TouchableOpacity>
                    </View>
                )}

                {message ? <Text className='text-success'>{message}</Text> : null}
                {errorMessage ? <Text className='text-danger'>{errorMessage}</Text> : null}
            </View>
        </PageLayout>
    );
}
