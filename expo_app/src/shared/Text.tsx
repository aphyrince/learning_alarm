import { createContext, use, type ComponentProps } from 'react';
import { Text as NativeText } from 'react-native';
import cn from '@/lib/utils/cn';

const NestedTextContext = createContext(false);

// 앱의 글자 크기 설정을 따르는 Text. 크기 클래스가 없으면 기본 크기를 쓴다.
// 다른 Text 안에 있으면 바깥 글자의 크기를 물려받는다.
export default function Text({ className, ...props }: ComponentProps<typeof NativeText>) {
    const nested = use(NestedTextContext);

    return (
        <NestedTextContext value>
            <NativeText
                {...props}
                className={cn(!nested && 'text-[length:var(--text-body)]', className)}
            />
        </NestedTextContext>
    );
}
