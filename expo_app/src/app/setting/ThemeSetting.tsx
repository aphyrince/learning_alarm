import { View, Text, TouchableOpacity } from 'react-native';
import React from 'react';
import { useColorScheme } from 'nativewind';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import PageHeader from '@/shared/PageHeader';
import cn from '@/lib/utils/cn';

export default function ThemeSetting() {
    const { colorScheme, setColorScheme, toggleColorScheme } = useColorScheme();

    return (
        <SafeAreaView className='bg-background' edges={['top']}>
            <View className='w-full h-full bg-background p-4 pb-0 gap-2 overflow-auto'>
                <PageHeader text='테마 설정' />
                <TouchableOpacity
                    className='flex flex-row p-4 items-center'
                    onPress={() => setColorScheme('dark')}
                >
                    <Text className='text-foreground flex-1 text-2xl'>
                        시스템 모드
                    </Text>
                    <View
                        className={cn(
                            'size-12 rounded-full border-2 border-border items-center justify-center',
                            colorScheme === undefined && 'bg-primary',
                        )}
                    >
                        <View className='size-6 rounded-full bg-border' />
                    </View>
                </TouchableOpacity>
                <TouchableOpacity
                    className='flex flex-row p-4 items-center'
                    onPress={() => setColorScheme('light')}
                >
                    <Text className='text-foreground flex-1 text-2xl'>
                        라이트 모드
                    </Text>
                    <View
                        className={cn(
                            'size-12 rounded-full border-2 border-border items-center justify-center',
                            colorScheme === 'light' && 'bg-primary',
                        )}
                    >
                        <View className='size-6 rounded-full bg-border' />
                    </View>
                </TouchableOpacity>
                <TouchableOpacity
                    className='flex flex-row p-4 items-center'
                    onPress={() => setColorScheme('dark')}
                >
                    <Text className='text-foreground flex-1 text-2xl'>
                        다크 모드
                    </Text>
                    <View
                        className={cn(
                            'size-12 rounded-full border-2 border-border items-center justify-center',
                            colorScheme === 'dark' && 'bg-primary',
                        )}
                    >
                        <View className='size-6 rounded-full bg-border' />
                    </View>
                </TouchableOpacity>
            </View>
        </SafeAreaView>
    );
}
