import { View } from 'react-native';
import Text from '@/shared/Text';

interface Props {
    label: string;
    value: string;
}

export default function InfoRow({ label, value }: Props) {
    return (
        <View className='flex flex-row items-center py-3'>
            <Text className='text-foreground-secondary w-24'>{label}</Text>
            <Text className='text-foreground flex-1 text-lg'>{value}</Text>
        </View>
    );
}
