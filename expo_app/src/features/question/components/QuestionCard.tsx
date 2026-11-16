import HorizonLine from '@/shared/HorizonLine';
import { router } from 'expo-router';
import { View, Text, TouchableOpacity } from 'react-native';

export default function QuestionCard() {
    return (
        <TouchableOpacity
            className='bg-surface p-4 gap-4 rounded-2xl'
            onPress={() => router.push('/quiz/1')}
        >
            <View className='flex flex-row items-center'>
                <View className='flex-1'>
                    <Text className='text-foreground'>문제 분야</Text>
                </View>
                <View className='gap-2 items-end justify-center'>
                    <Text className='text-foreground'>날짜</Text>
                    <Text className='text-foreground'>난이도</Text>
                </View>
            </View>
            <HorizonLine />
            <View className='justify-center'>
                <Text className='text-foreground'>프롬프트 내용</Text>
            </View>
        </TouchableOpacity>
    );
}
