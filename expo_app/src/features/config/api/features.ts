import { request } from '@/lib/api/request';
import { disabledFeatures, parseFeatures, type Features } from '../schemas';

// 로그인 전에도 호출하는 공개 API. 실패하면 모든 선택 기능을 끈 설정을 돌려준다.
export async function getFeatures(): Promise<Features> {
    try {
        const response = await request('/v1/features', { method: 'GET' });
        return parseFeatures(await response.json());
    } catch (error) {
        console.warn('서버 기능 설정을 불러오지 못해 선택 기능을 끕니다.', error);
        return disabledFeatures;
    }
}
