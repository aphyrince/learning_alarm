import { View, Text } from 'react-native';
import React from 'react';
import { Tabs } from 'expo-router';
import { TabsScreen } from 'expo-router/build/native-tabs/NativeTabsView.shared.js';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function MainLayout() {
    return (
        <Tabs screenOptions={{ headerShown: false }}>
            <Tabs.Screen name='index' options={{ animation: 'shift' }} />
            <Tabs.Screen name='questions' />
            <Tabs.Screen name='statistics' />
            <Tabs.Screen name='mypage' />
        </Tabs>
    );
}
