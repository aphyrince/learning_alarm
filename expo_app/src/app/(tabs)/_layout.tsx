import { View, Text } from 'react-native';
import React from 'react';
import { Tabs } from 'expo-router';
import { TabsScreen } from 'expo-router/build/native-tabs/NativeTabsView.shared.js';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AlarmClock, House, LibraryBig, Settings } from 'lucide-react-native';
import { useColorScheme, useUnstableNativeVariable } from 'nativewind';
import { themes } from '@/constants/theme';
import { TabBarIcon } from 'expo-router/build/react-navigation/bottom-tabs/views/TabBarIcon.js';

export default function TabLayout() {
    const background = useUnstableNativeVariable('--color-background');
    const primary = useUnstableNativeVariable('--color-primary');
    const secondary = useUnstableNativeVariable('--color-secondary');
    const foregroundSecondary = useUnstableNativeVariable(
        '--color-foreground-secondary',
    );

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
                    tabBarIcon: ({ color, size }) => (
                        <AlarmClock color={color} size={size} />
                    ),
                }}
            />
            <Tabs.Screen
                name='questions'
                options={{
                    title: '문제 기록',
                    tabBarIcon: ({ color, size }) => (
                        <LibraryBig color={color} size={size} />
                    ),
                }}
            />
            {/* <Tabs.Screen name='statistics' /> */}
            <Tabs.Screen
                name='setting'
                options={{
                    title: '설정',
                    tabBarIcon: ({ color, size }) => (
                        <Settings color={color} size={size} />
                    ),
                }}
            />
        </Tabs>
    );
}
