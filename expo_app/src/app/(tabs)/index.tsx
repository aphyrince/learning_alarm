import { View, FlatList, Text, TouchableOpacity } from 'react-native';
import { Plus } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { router } from 'expo-router';
import PageLayout from '@/shared/PageLayout';
import AlarmCard from '@/features/alarm/components/AlarmCard';
import { useAlarms } from '@/features/alarm/hooks/useAlarms';
import { parseTime } from '@/features/alarm/utils/time';

export default function HomeScreen() {
    const primaryForeground = useUnstableNativeVariable('--color-primary-foreground');
    const { alarms, toggle, remove } = useAlarms();

    // 시간이 이른 알람부터 보여 준다.
    const sorted = [...alarms].sort((a, b) => {
        const x = parseTime(a.time);
        const y = parseTime(b.time);
        return x.hour * 60 + x.minute - (y.hour * 60 + y.minute);
    });

    return (
        <PageLayout>
            <FlatList
                data={sorted}
                keyExtractor={(alarm) => alarm.id}
                renderItem={({ item }) => (
                    <AlarmCard alarm={item} onToggle={toggle} onRemove={remove} />
                )}
                contentContainerStyle={{ gap: 16, paddingBottom: 80 }}
                ListEmptyComponent={
                    <View className='items-center py-16 gap-2'>
                        <Text className='text-foreground text-xl'>등록된 알람이 없습니다.</Text>
                        <Text className='text-foreground-secondary'>
                            + 버튼을 눌러 알람을 추가해 보세요.
                        </Text>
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
