import NavBar from '@/components/NavBar';
import HistoryScreen from '@/components/screens/History';
import HomeScreen from '@/components/screens/Home';
import SettingScreen from '@/components/screens/Setting';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function Index() {
    return (
        <SafeAreaView>
            <HomeScreen />
            <HistoryScreen />
            <SettingScreen />

            <NavBar />
        </SafeAreaView>
    );
}
