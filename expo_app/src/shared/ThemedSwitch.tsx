import { Switch } from 'react-native';
import { useUnstableNativeVariable } from 'nativewind';

interface Props {
    value: boolean;
    onValueChange: (value: boolean) => void;
}

// 앱 테마 색상을 적용한 스위치.
export default function ThemedSwitch({ value, onValueChange }: Props) {
    const primary = useUnstableNativeVariable('--color-primary');
    const border = useUnstableNativeVariable('--color-border');
    const thumb = useUnstableNativeVariable('--color-primary-foreground');

    return (
        <Switch
            value={value}
            onValueChange={onValueChange}
            trackColor={{ false: border, true: primary }}
            thumbColor={thumb}
            ios_backgroundColor={border}
        />
    );
}
