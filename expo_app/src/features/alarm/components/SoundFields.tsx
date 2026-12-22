import { useState } from 'react';
import { Platform, View } from 'react-native';
import { Volume2 } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import Dropdown from '@/shared/Dropdown';
import PressableScale from '@/shared/PressableScale';
import Reveal from '@/shared/Reveal';
import ThemedSwitch from '@/shared/ThemedSwitch';
import { getAlarmModule, hasAlarmModule } from '../../../../modules/alarm-module/src';
import type { AlarmSoundType } from '../types/Alarm';
import { defaultSoundSettings, type SoundSettings } from '../utils/sound';
import LevelSlider from './LevelSlider';
import Text from '@/shared/Text';

const soundTypes: AlarmSoundType[] = ['alarm', 'notification', 'ringtone'];
const MIN_VIBRATION = 10;

interface Props {
    value: SoundSettings;
    onChange: (changes: Partial<SoundSettings>) => void;
}

// 알람별 벨소리·소리 크기·진동 설정. 진동을 끄면 세기를 0으로 저장한다.
export default function SoundFields({ value, onChange }: Props) {
    const { t } = useTranslation();
    const foreground = useUnstableNativeVariable('--color-foreground');
    const [previewFailed, setPreviewFailed] = useState(false);
    const { soundType, soundVolume, vibrationStrength } = value;
    const vibrates = vibrationStrength > 0;

    if (!hasAlarmModule()) {
        return <Text className='text-foreground-secondary'>{t('form.soundUnsupported')}</Text>;
    }

    const preview = async () => {
        setPreviewFailed(false);
        try {
            await getAlarmModule().previewSound(soundType, soundVolume, vibrationStrength);
        } catch (error) {
            console.error(error);
            setPreviewFailed(true);
        }
    };

    return (
        <View className='gap-5 rounded-2xl bg-surface p-4'>
            <Dropdown
                label={t('form.soundType')}
                value={soundType}
                options={soundTypes.map((type) => ({ value: type, label: t(`sound.${type}`) }))}
                onChange={(next) => onChange({ soundType: next })}
            />
            <LevelSlider
                label={t('form.soundVolume')}
                value={soundVolume}
                onChange={(next) => onChange({ soundVolume: next })}
            />
            <View className='flex flex-row items-center justify-between'>
                <Text className='text-foreground text-lg'>{t('form.vibration')}</Text>
                <ThemedSwitch
                    value={vibrates}
                    onValueChange={(enabled) =>
                        onChange({
                            vibrationStrength: enabled ? defaultSoundSettings.vibrationStrength : 0,
                        })
                    }
                />
            </View>
            <Reveal visible={vibrates}>
                <LevelSlider
                    label={t('form.vibrationStrength')}
                    value={vibrationStrength}
                    min={MIN_VIBRATION}
                    onChange={(next) => onChange({ vibrationStrength: next })}
                />
            </Reveal>
            {Platform.OS === 'ios' && (
                <Text className='text-foreground-secondary'>{t('form.iosVibration')}</Text>
            )}
            <PressableScale
                containerStyle={{ alignSelf: 'flex-start' }}
                className='flex flex-row items-center gap-2 rounded-full bg-background px-4 py-2'
                onPress={() => void preview()}
                accessibilityHint={t('form.previewHint')}
            >
                <Volume2 size={18} color={foreground} />
                <Text className='text-foreground'>{t('form.preview')}</Text>
            </PressableScale>
            {previewFailed && <Text className='text-danger'>{t('form.previewFailed')}</Text>}
        </View>
    );
}
