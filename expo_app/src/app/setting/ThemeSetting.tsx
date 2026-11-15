import { View, Text, TouchableOpacity } from 'react-native';
import React from 'react';
import { useColorScheme } from 'nativewind';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function ThemeSetting() {
    const { toggleColorScheme } = useColorScheme();
    return (
        <SafeAreaView className='bg-background' edges={['top']}>
            <View className='w-full h-full bg-background p-4 pb-0 gap-2 overflow-auto'>
                <TouchableOpacity onPress={() => router.back()}>
                    <Text>back</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={toggleColorScheme}>
                    <Text>테마 바꾸기</Text>
                </TouchableOpacity>
            </View>
        </SafeAreaView>
    );
}
