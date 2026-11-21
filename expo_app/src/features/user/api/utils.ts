export { parseUser } from './session/schemas';

export class ApiError extends Error {
    constructor(readonly status: number) {
        super(`API 요청 실패: ${status}`);
        this.name = 'ApiError';
    }
}

export async function request(path: string, options: RequestInit): Promise<Response> {
    const apiUrl = process.env.EXPO_PUBLIC_API_URL;
    if (!apiUrl) {
        throw new Error('EXPO_PUBLIC_API_URL이 설정되지 않았습니다.');
    }

    const url = new URL(apiUrl);
    // 개발 모드에서는 HTTP를 허용하지만, 배포 모드에서는 HTTPS만 허용.
    if (url.protocol !== 'https:' && !(__DEV__ && url.protocol === 'http:')) {
        throw new Error('API URL은 HTTPS를 사용해야 합니다.');
    }
    if (url.username || url.password || url.search || url.hash) {
        throw new Error('유효하지 않은 API URL입니다.');
    }

    const response = await fetch(`${apiUrl.replace(/\/+$/, '')}${path}`, options);

    if (!response.ok) {
        throw new ApiError(response.status);
    }

    return response;
}
