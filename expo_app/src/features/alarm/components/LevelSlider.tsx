import { Slider } from '@expo/ui';
import { View } from 'react-native';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import NativeHost from '@/shared/NativeHost';
import Text from '@/shared/Text';

const STEP = 5;

interface Props {
    label: string;
    value: number; // 0 ~ 100
    min?: number;
    onChange: (value: number) => void;
}

export default function LevelSlider({ label, value, min = 0, onChange }: Props) {
    const { t } = useTranslation();

    return (
        <View className='gap-2'>
            <View className='flex flex-row items-center justify-between'>
                <Text className='text-foreground text-lg'>{label}</Text>
                <Text className='text-foreground font-bold'>
                    {value === 0 ? t('form.levelOff') : `${value}%`}
                </Text>
            </View>
            <NativeHost matchContents={{ vertical: true }} style={{ width: '100%' }}>
                <Slider
                    value={value}
                    min={min}
                    max={100}
                    onValueChange={(next) => onChange(Math.round(next / STEP) * STEP)}
                />
            </NativeHost>
        </View>
    );
}
