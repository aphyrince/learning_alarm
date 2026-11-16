import { View, Text, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useUnstableNativeVariable } from 'nativewind';
import { Check, X } from 'lucide-react-native';
import { router } from 'expo-router';
import PageHeader from '@/shared/PageHeader';

export default function CreateAlarmScreen() {
    const primary = useUnstableNativeVariable('--color-primary');
    const secondary = useUnstableNativeVariable('--color-secondary');
    const foreground = useUnstableNativeVariable('--color-foreground');
    const primary_foreground = useUnstableNativeVariable(
        '--color-primary-foreground',
    );

    return (
        <SafeAreaView className='bg-background' edges={['top']}>
            <View className='w-full h-full bg-backgroundp p-4 pb-16 gap-4 overflow-auto'>
                <PageHeader text={'알람 추가'} />
                <Text className='text-foreground'>알람 이름</Text>
                <Text className='text-foreground'>시간</Text>
                <Text className='text-foreground'>반복</Text>
                <Text className='text-foreground'>문제 주제</Text>
                <Text className='text-foreground'>난이도</Text>
                <Text className='text-foreground'>알람 소리 등의 설정</Text>
                <TouchableOpacity className='absolute bottom-4 left-4 right-4 bg-primary p-4 rounded-full items-center'>
                    <Check size={32} color={primary_foreground} />
                </TouchableOpacity>
            </View>
        </SafeAreaView>
    );
}
