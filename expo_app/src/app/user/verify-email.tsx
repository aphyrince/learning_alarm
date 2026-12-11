import { useCallback, useEffect, useRef, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import PageLayout from '@/shared/PageLayout';
import PageHeader from '@/shared/PageHeader';
import ConFirmButton from '@/features/user/components/ConFirmButton';
import InputCard from '@/features/user/components/InputCard';
import { useUser } from '@/features/user/hooks/useUser';
import { useEmailStatus, useEmailVerification } from '@/features/user/hooks/useEmailVerification';
import { useFeatures } from '@/features/config/hooks/useFeatures';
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
    const { auto, sent, sendFailed } = useLocalSearchParams<{ auto?: string; sent?: string; sendFailed?: string }>();
    const { features } = useFeatures();
    const policy = features.emailVerification;
    const { data: user, isPending: userPending } = useUser();
    const status = useEmailStatus(!!user);
    const { send, verify } = useEmailVerification();

    const [code, setCode] = useState('');
    const [message, setMessage] = useState(sent === '1' ? '인증번호를 보냈습니다. 메일을 확인해 주세요.' : '');
    const [errorMessage, setErrorMessage] = useState(
        sendFailed === '1' ? '인증 메일을 보내지 못했습니다. 다시 시도해 주세요.' : '',
    );
    const [availableAt, setAvailableAt] = useState(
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
            await send.mutateAsync();
            setMessage(`${status.data?.email ?? '이메일'}로 인증번호를 보냈습니다.`);
        } catch (error) {
            console.error(error);
            setErrorMessage(sendCodeErrorMessage(error));
            if (!isResendCooldown(error)) return;
        }
        startCooldown();
    }, [send, startCooldown, status.data?.email]);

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
            setErrorMessage(`${policy.codeLength}자리 숫자를 입력해 주세요.`);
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

    const goHome = () => router.replace('/');

    return (
        <PageLayout>
            <PageHeader text='이메일 인증' />
            <View className='gap-6'>
                {status.isPending && <Text className='text-foreground-secondary'>불러오는 중...</Text>}
                {status.isError && (
                    <Text className='text-danger'>인증 상태를 불러오지 못했습니다.</Text>
                )}

                {status.data && !status.data.email && (
                    <Text className='text-foreground-secondary'>
                        계정에 등록된 이메일이 없어 인증할 수 없습니다.
                    </Text>
                )}

                {status.data?.verified && (
                    <View className='gap-6'>
                        <Text className='text-success text-xl'>이메일 인증이 완료되었습니다.</Text>
                        <ConFirmButton text='확인' onPress={goHome} />
                    </View>
                )}

                {status.data && status.data.email && !status.data.verified && (
                    <View className='gap-6'>
                        {!status.data.deliveryAvailable ? (
                            <Text className='text-foreground-secondary'>
                                현재 서버에서 인증 메일을 보낼 수 없습니다. 나중에 다시 시도해 주세요.
                            </Text>
                        ) : (
                            <>
                                <Text className='text-foreground-secondary'>
                                    {status.data.email}로 받은 {policy.codeLength}자리 인증번호를
                                    입력해 주세요. 인증번호는{' '}
                                    {Math.round(policy.codeTtlSeconds / 60)}분 동안 유효합니다.
                                </Text>
                                <InputCard
                                    label='인증번호'
                                    value={code}
                                    onChangeText={(text) =>
                                        setCode(sanitizeCode(text, policy.codeLength))
                                    }
                                    placeholder={'0'.repeat(policy.codeLength)}
                                    keyboardType='number-pad'
                                    maxLength={policy.codeLength}
                                />
                                <ConFirmButton
                                    text='인증하기'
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
                                            ? `인증번호 재전송 (${formatCountdown(secondsLeft)})`
                                            : '인증번호 재전송'}
                                    </Text>
                                </TouchableOpacity>
                            </>
                        )}
                        <TouchableOpacity onPress={goHome} className='items-center'>
                            <Text className='text-foreground-secondary'>나중에 하기</Text>
                        </TouchableOpacity>
                    </View>
                )}

                {message ? <Text className='text-success'>{message}</Text> : null}
                {errorMessage ? <Text className='text-danger'>{errorMessage}</Text> : null}
            </View>
        </PageLayout>
    );
}
