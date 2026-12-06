import { useState } from 'react';
import { Text, FlatList, TouchableOpacity, View } from 'react-native';
import { useAlarms } from '../hooks/useAlarms';
import AlarmCard from './AlarmCard';
import EmptyAlarmCard from './EmptyAlarmCard';

export default function AlarmList() {
    const { alarms, toggle, remove, move, sortByTime } = useAlarms();
    const [reordering, setReordering] = useState(false);

    // 사용자가 정한 순서대로 보여 준다.
    return (
        <FlatList
            data={alarms}
            keyExtractor={(alarm) => alarm.id}
            extraData={reordering}
            renderItem={({ item, index }) => (
                <AlarmCard
                    alarm={item}
                    onToggle={toggle}
                    onRemove={remove}
                    reorder={reordering
                        ? {
                            canMoveUp: index > 0,
                            canMoveDown: index < alarms.length - 1,
                            onMove: (offset) => move(item.id, offset),
                        }
                        : undefined}
                />
            )}
            contentContainerStyle={{ gap: 16, paddingBottom: 80 }}
            ListHeaderComponent={
                alarms.length > 1 ? (
                    <View className='flex flex-row justify-end items-center gap-4'>
                        {reordering && (
                            <TouchableOpacity onPress={sortByTime}>
                                <Text className='text-foreground-secondary'>시간순 정렬</Text>
                            </TouchableOpacity>
                        )}
                        <TouchableOpacity onPress={() => setReordering((value) => !value)}>
                            <Text className='text-primary font-bold'>{reordering ? '완료' : '순서 변경'}</Text>
                        </TouchableOpacity>
                    </View>
                ) : undefined
            }
            ListEmptyComponent={<EmptyAlarmCard />}
        />
    );
}
