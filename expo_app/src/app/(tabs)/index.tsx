import { View, FlatList, Text, TouchableOpacity } from 'react-native';
import { Plus } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';
import { router } from 'expo-router';
import PageLayout from '@/shared/PageLayout';
import AlarmCard from '@/features/alarm/components/AlarmCard';
import { useAlarms } from '@/features/alarm/hooks/useAlarms';
import { parseTime } from '@/features/alarm/utils/time';
import CreateAlarmBtn from '@/features/alarm/components/CreateAlarmBtn';
import AlarmList from '@/features/alarm/components/AlarmList';

export default function HomeScreen() {
    return (
        <PageLayout>
            <AlarmList />
            <CreateAlarmBtn />
        </PageLayout>
    );
}
