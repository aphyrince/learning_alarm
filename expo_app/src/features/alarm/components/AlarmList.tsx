import { FlatList } from 'react-native';
import { useAlarms } from '../hooks/useAlarms';
import AlarmCard from './AlarmCard';
import EmptyAlarmCard from './EmptyAlarmCard';
import useAlarmReordering from '../hooks/useAlarmReordering';
import AlarmListHeader from './AlarmListHeader';

export default function AlarmList() {
    const { alarms, toggle, remove, move } = useAlarms();
    const reordering = useAlarmReordering((s) => s.reordering);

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
                    reorder={
                        reordering
                            ? {
                                  canMoveUp: index > 0,
                                  canMoveDown: index < alarms.length - 1,
                                  onMove: (offset) => move(item.id, offset),
                              }
                            : undefined
                    }
                />
            )}
            contentContainerStyle={{ gap: 16, paddingBottom: 80 }}
            ListHeaderComponent={AlarmListHeader}
            ListEmptyComponent={<EmptyAlarmCard />}
        />
    );
}
