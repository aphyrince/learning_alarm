import { SegmentedControl } from '@expo/ui/community/segmented-control';
import { useColorScheme } from 'nativewind';
import { View } from 'react-native';
import type { Option } from './Dropdown';
import Text from '@/shared/Text';

interface Props<T extends string> {
    label: string;
    value: T;
    options: readonly Option<T>[];
    onChange: (value: T) => void;
}

// 선택지가 적을 때 쓰는 네이티브 세그먼트 컨트롤.
export default function Segments<T extends string>({ label, value, options, onChange }: Props<T>) {
    const { colorScheme } = useColorScheme();

    return (
        <View className='gap-3'>
            <Text className='text-foreground text-lg'>{label}</Text>
            <SegmentedControl
                values={options.map((option) => option.label)}
                selectedIndex={options.findIndex((option) => option.value === value)}
                onChange={({ nativeEvent }) => {
                    const option = options[nativeEvent.selectedSegmentIndex];
                    if (option) onChange(option.value);
                }}
                appearance={colorScheme === 'dark' ? 'dark' : 'light'}
                accessibilityLabel={label}
            />
        </View>
    );
}
