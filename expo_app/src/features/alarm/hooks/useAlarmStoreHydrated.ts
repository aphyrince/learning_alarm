import { useEffect, useState } from 'react';
import { useAlarmStore } from './useAlarmStore';

// 저장된 알람을 읽어 오기 전에는 목록이 비어 있으므로, 읽기가 끝났는지 알려 준다.
export function useAlarmStoreHydrated() {
    const [hydrated, setHydrated] = useState(() => useAlarmStore.persist.hasHydrated());

    useEffect(() => {
        if (useAlarmStore.persist.hasHydrated()) setHydrated(true);
        return useAlarmStore.persist.onFinishHydration(() => setHydrated(true));
    }, []);

    return hydrated;
}
