import { Picker } from '@expo/ui';
import { View } from 'react-native';
import NativeHost from './NativeHost';
import Text from '@/shared/Text';

export interface Option<T extends string> {
    value: T;
    label: string;
}

interface Props<T extends string> {
    label: string;
    value: T;
    options: readonly Option<T>[];
    onChange: (value: T) => void;
}

// 이름 옆에 네이티브 드롭다운을 두는 선택 행.
export default function Dropdown<T extends string>({ label, value, options, onChange }: Props<T>) {
    return (
        <View className='flex flex-row items-center justify-between gap-4'>
            <Text className='shrink text-foreground text-lg'>{label}</Text>
            <NativeHost matchContents>
                <Picker selectedValue={value} onValueChange={onChange} accessibilityLabel={label}>
                    {options.map((option) => (
                        <Picker.Item key={option.value} label={option.label} value={option.value} />
                    ))}
                </Picker>
            </NativeHost>
        </View>
    );
}
