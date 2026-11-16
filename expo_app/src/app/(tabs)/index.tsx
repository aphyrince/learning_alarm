import { View, FlatList, TouchableOpacity } from 'react-native';
import AlarmCard from '@/features/alarm/components/AlarmCard';
import { Menu, Plus } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { router } from 'expo-router';
import PageLayout from '@/shared/PageLayout';

export default function HomeScreen() {
    const foreground = useUnstableNativeVariable('--color-foreground');
    const primaryForeground = useUnstableNativeVariable(
        '--color-primary-foreground',
    );
    return (
        <PageLayout>
            <FlatList
                data={[1, 2, 3, 4, 5, 6, 7, 8]}
                renderItem={() => <AlarmCard />}
                contentContainerStyle={{ gap: 16, paddingBottom: 80 }}
                ListHeaderComponent={
                    <View className='p-4'>
                        <TouchableOpacity className='justify-center ml-auto'>
                            <Menu size={20} color={foreground} />
                        </TouchableOpacity>
                    </View>
                }
            />
            <TouchableOpacity
                className='absolute bottom-4 right-4 bg-primary size-16 rounded-full items-center justify-center'
                onPress={() => router.push('/alarm/create')}
            >
                <Plus size={28} color={primaryForeground} strokeWidth={3} />
            </TouchableOpacity>
        </PageLayout>
    );
}
