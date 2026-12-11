import { type PropsWithChildren } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import PageHeader from '@/shared/PageHeader';

type Props = PropsWithChildren<{ title: string; subtitle: string }>;

export default function AuthLayout({ title, subtitle, children }: Props) {
    return (
        <SafeAreaView className='flex-1 bg-background' edges={['top', 'bottom']}>
            <KeyboardAvoidingView
                className='flex-1'
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
                <PageHeader text='' />
                <ScrollView
                    keyboardShouldPersistTaps='handled'
                    contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingBottom: 40 }}
                >
                    <View className='w-full max-w-lg self-center gap-8'>
                        <View className='gap-3 pt-2'>
                            <Text className='text-primary text-base font-bold'>배움알람</Text>
                            <Text className='text-foreground text-3xl font-bold'>{title}</Text>
                            <Text className='text-foreground-secondary text-base leading-6'>
                                {subtitle}
                            </Text>
                        </View>
                        {children}
                    </View>
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}
