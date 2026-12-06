import { useQuery } from '@tanstack/react-query';
import { freshQuery } from '@/lib/storage/freshQuery';
import { getFeatures } from '../api/features';
import { disabledFeatures } from '../schemas';

export const featureKeys = { all: ['features'] as const };

// 저장된 이전 설정은 믿지 않고, 이번 화면에서 서버에서 받은 값만 사용한다.
export function useFeatures() {
    const query = useQuery({
        queryKey: featureKeys.all,
        queryFn: getFeatures,
        ...freshQuery,
    });

    return {
        features: query.isFetchedAfterMount && query.data ? query.data : disabledFeatures,
        isLoading: !query.isFetchedAfterMount,
    };
}
