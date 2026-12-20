import Animated, { FadeInDown, FadeOutLeft, LinearTransition } from 'react-native-reanimated';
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
        <Animated.FlatList
            data={alarms}
            keyExtractor={(alarm) => alarm.id}
            extraData={reordering}
            itemLayoutAnimation={LinearTransition}
            renderItem={({ item, index }) => (
                <Animated.View
                    entering={FadeInDown.delay(Math.min(index, 8) * 40)}
                    exiting={FadeOutLeft}
                >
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
                </Animated.View>
            )}
            contentInsetAdjustmentBehavior='automatic'
            contentContainerStyle={{ gap: 16, paddingBottom: 80 }}
            ListHeaderComponent={AlarmListHeader}
            ListEmptyComponent={<EmptyAlarmCard />}
        />
    );
}
