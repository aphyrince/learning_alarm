import PageLayout from '@/shared/PageLayout';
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
