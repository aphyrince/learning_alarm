import type { PropsWithChildren } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { useUnstableNativeVariable } from 'nativewind';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from '@/features/settings/hooks/useTranslation';
import HeaderCloseButton from './HeaderCloseButton';

type Props = PropsWithChildren<{
    // 네이티브 헤더에 표시할 제목. 없으면 헤더가 없는 탭 화면으로 보고 상단 여백을 준다.
    title?: string;
    // 뒤로 가기 대신 닫기 버튼을 보여 준다.
    onClose?: () => void;
    // 네이티브 헤더에 검색창을 보여 준다.
    onSearch?: (keyword: string) => void;
}>;

export default function PageLayout({ title, onClose, onSearch, children }: Props) {
    const { t } = useTranslation();
    const foreground = useUnstableNativeVariable('--color-foreground');
    const secondary = useUnstableNativeVariable('--color-foreground-secondary');

    return (
        <SafeAreaView className='flex-1 bg-background' edges={title === undefined ? ['top'] : []}>
            {title !== undefined && (
                <Stack.Screen
                    options={{
                        title,
                        ...(onClose && {
                            headerBackVisible: false,
                            headerRight: () => <HeaderCloseButton onPress={onClose} />,
                        }),
                        ...(onSearch && {
                            headerSearchBarOptions: {
                                placeholder: t('common.search'),
                                onChangeText: (event) => onSearch(event.nativeEvent.text),
                                hideWhenScrolling: false,
                                textColor: foreground,
                                headerIconColor: foreground,
                                hintTextColor: secondary,
                            },
                        }),
                    }}
                />
            )}
            <View className='flex-1 p-4 pb-0 gap-4'>{children}</View>
        </SafeAreaView>
    );
}
