import { View, Text, TouchableOpacity } from 'react-native';
import React from 'react';
import { router } from 'expo-router';

export default function AlarmCard() {
    return (
        <TouchableOpacity
            className='bg-surface p-4 gap-4 rounded-2xl'
            onPress={() => router.push('/alarm/1')}
        >
            <View className='flex flex-row'>
                <View className='flex-1 gap-4'>
                    <Text className='text-foreground'>알람 카드</Text>
                    <Text className='text-foreground text-4xl font-bold'>
                        8:00 AM
                    </Text>
                </View>
                <View>
                    <Text className='flex-1 text-foreground-secondary'>
                        월 화 수 목 금 토 일
                    </Text>
                    <TouchableOpacity onPress={(e) => e.stopPropagation()}>
                        <View className='p-1 h-8 w-14 rounded-full bg-primary ml-auto justify-center'>
                            <View className='size-6 rounded-full bg-foreground ml-auto' />
                        </View>
                    </TouchableOpacity>
                </View>
            </View>
            <View className='w-full h-[1px] bg-secondary' />
            <View className='flex flex-row'>
                <Text className='flex-1 text-foreground-secondary'>
                    학습 주제 :
                </Text>
                <Text className='text-foreground-secondary'>돼지</Text>
            </View>
        </TouchableOpacity>
    );
}
