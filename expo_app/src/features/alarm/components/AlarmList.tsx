import { View, Text, FlatList } from 'react-native';
import { useAlarms } from '../hooks/useAlarms';
import { parseTime } from '../utils/time';
import AlarmCard from './AlarmCard';
import EmptyAlarmCard from './EmptyAlarmCard';

export default function AlarmList() {
    const { alarms, toggle, remove } = useAlarms();

    // 시간이 이른 알람부터 보여 준다.
    const sorted = [...alarms].sort((a, b) => {
        const x = parseTime(a.time);
        const y = parseTime(b.time);
        return x.hour * 60 + x.minute - (y.hour * 60 + y.minute);
    });

    return (
        <FlatList
            data={sorted}
            keyExtractor={(alarm) => alarm.id}
            renderItem={({ item }) => (
                <AlarmCard alarm={item} onToggle={toggle} onRemove={remove} />
            )}
            contentContainerStyle={{ gap: 16, paddingBottom: 80 }}
            ListEmptyComponent={<EmptyAlarmCard />}
        />
    );
}
