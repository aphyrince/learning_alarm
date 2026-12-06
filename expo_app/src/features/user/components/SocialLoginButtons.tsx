import { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import ConFirmButton from './ConFirmButton';
import { useFeatures } from '@/features/config/hooks/useFeatures';
import { useSocialLogin } from '../hooks/useSocialLogin';
import { googleClientId } from '../social/providers';
import { listSocialOptions, socialErrorMessage } from '../social/socialLogic';

interface Props {
    onSuccess: () => void;
}

// 서버가 켠 소셜 로그인만 보여준다. 꺼져 있으면 아무것도 그리지 않는다.
export default function SocialLoginButtons({ onSuccess }: Props) {
    const { features } = useFeatures();
    const { mutateAsync, isPending } = useSocialLogin();
    const [errorMessage, setErrorMessage] = useState('');
    const options = listSocialOptions(features, Platform.OS, { googleClientId: googleClientId() });

    if (options.length === 0) return null;

    const handlePress = async (provider: (typeof options)[number]['provider'], mock: boolean) => {
        setErrorMessage('');
        try {
            await mutateAsync({ provider, mock, naverClientId: features.socialAuth.naverClientId });
            onSuccess();
        } catch (error) {
            const message = socialErrorMessage(error);
            if (message) {
                console.error(error);
                setErrorMessage(message);
            }
        }
    };

    return (
        <View className='gap-4'>
            <Text className='text-foreground-secondary text-center'>또는</Text>
            {options.map((option) => (
                <ConFirmButton
                    key={option.provider}
                    variant='outline'
                    size='md'
                    text={option.label}
                    disabled={isPending}
                    onPress={() => handlePress(option.provider, option.mock)}
                />
            ))}
            {features.socialAuth.mode === 'mock' && (
                <Text className='text-foreground-secondary text-center'>
                    서버가 개발용 소셜 로그인 모드입니다. 실제 계정 인증은 하지 않습니다.
                </Text>
            )}
            {errorMessage ? <Text className='text-danger'>{errorMessage}</Text> : null}
        </View>
    );
}
