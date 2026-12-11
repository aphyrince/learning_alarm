import { Tabs } from 'expo-router';
import { AlarmClock, LibraryBig, Settings } from 'lucide-react-native';
import { useUnstableNativeVariable } from 'nativewind';

export default function TabLayout() {
    const background = useUnstableNativeVariable('--color-background');
    const primary = useUnstableNativeVariable('--color-primary');
    const secondary = useUnstableNativeVariable('--color-secondary');
    const foregroundSecondary = useUnstableNativeVariable('--color-foreground-secondary');

    return (
        <Tabs
            screenOptions={{
                headerShown: false,

                tabBarActiveTintColor: primary,
                tabBarInactiveTintColor: foregroundSecondary,

                tabBarStyle: {
                    backgroundColor: background,
                    borderBlockColor: secondary,
                    elevation: 0,
                    height: 80,
                },
                tabBarLabelStyle: {
                    fontSize: 11,
                    fontWeight: '600',
                    marginTop: 4,
                },
            }}
        >
            <Tabs.Screen
                name='index'
                options={{
                    title: '알람',
                    tabBarIcon: ({ color, size }) => <AlarmClock color={color} size={size} />,
                }}
            />
            <Tabs.Screen
                name='questions'
                options={{
                    title: '문제 기록',
                    tabBarIcon: ({ color, size }) => <LibraryBig color={color} size={size} />,
                }}
            />
            <Tabs.Screen name='statistics' options={{ href: null }} />
            <Tabs.Screen
                name='setting'
                options={{
                    title: '설정',
                    tabBarIcon: ({ color, size }) => <Settings color={color} size={size} />,
                }}
            />
        </Tabs>
    );
}
