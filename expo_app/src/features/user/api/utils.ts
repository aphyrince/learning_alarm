import type User from '../types/User';
import { userResponseSchema } from './session/schemas';

export class ApiError extends Error {
    constructor(readonly status: number) {
        super(`API 요청 실패: ${status}`);
        this.name = 'ApiError';
    }
}

export async function request(
    path: string,
    options: RequestInit,
): Promise<Response> {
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

    const response = await fetch(
        `${apiUrl.replace(/\/+$/, '')}${path}`,
        options,
    );

    if (!response.ok) {
        throw new ApiError(response.status);
    }

    return response;
}

// 서버 응답에 id, name, createdAt 이 올바르게 들어 있는지 확인.
export function parseUser(value: unknown): User {
    const result = userResponseSchema.safeParse(value);
    if (!result.success) {
        throw new Error('유효하지 않은 사용자 응답입니다.');
    }

    // 서버가 보내는 날짜 문자열을 앱의 User 타입에 맞게 Date 객체로 변환.
    const createdAt = new Date(result.data.createdAt);
    if (Number.isNaN(createdAt.getTime())) {
        throw new Error('유효하지 않은 사용자 생성 시각입니다.');
    }
    return {
        id: result.data.id,
        name: result.data.name,
        ...(result.data.email !== undefined
            ? { email: result.data.email }
            : {}),
        createdAt,
    };
}
