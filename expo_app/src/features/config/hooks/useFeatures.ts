import { useQuery } from '@tanstack/react-query';
import { cachedQuery, freshness } from '@/lib/storage/freshQuery';
import { getFeatures } from '../api/features';
import { disabledFeatures } from '../schemas';

export const featureKeys = { all: ['features'] as const };

// 앱을 켠 시각. 저장소에서 복원된 이전 실행의 설정은 믿지 않는다.
const sessionStartedAt = Date.now();

// 이번 실행에서 서버에서 받은 설정만 사용한다. 받은 뒤에는 화면마다 다시 요청하지 않는다.
export function useFeatures() {
    const query = useQuery({
        queryKey: featureKeys.all,
        queryFn: getFeatures,
        ...cachedQuery(freshness.features),
        refetchOnMount: (current) =>
            current.state.dataUpdatedAt < sessionStartedAt || current.isStale(),
    });
    const fetchedThisSession = query.data !== undefined && query.dataUpdatedAt >= sessionStartedAt;

    return {
        features: fetchedThisSession && query.data ? query.data : disabledFeatures,
        isLoading: !fetchedThisSession && !query.isError,
    };
}
