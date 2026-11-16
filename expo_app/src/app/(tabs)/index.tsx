import { View, Text, FlatList, TouchableOpacity } from 'react-native';
import React from 'react';
import AlarmCard from '@/features/alarm/components/AlarmCard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { router } from 'expo-router';

export default function HomeScreen() {
    const primary = useUnstableNativeVariable('--color-primary');
    const primaryForeground = useUnstableNativeVariable(
        '--color-primary-foreground',
    );
    return (
        <SafeAreaView className='bg-background' edges={['top']}>
            <View className='w-full h-full bg-background p-4 pb-0 gap-4 overflow-auto'>
                <FlatList
                    data={[1, 2, 3, 4, 5, 6, 7, 8]}
                    renderItem={() => <AlarmCard />}
                    contentContainerStyle={{ gap: 16, paddingBottom: 80 }}
                />
                <TouchableOpacity
                    className='absolute bottom-4 right-4 bg-primary size-16 rounded-full items-center justify-center'
                    onPress={() => router.push('/alarm/create')}
                >
                    <Plus size={28} color={primaryForeground} strokeWidth={3} />
                </TouchableOpacity>
            </View>
        </SafeAreaView>
    );
}
