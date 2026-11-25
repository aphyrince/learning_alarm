import { timingSafeEqual } from 'node:crypto';
import type {
    FastifyInstance,
    FastifyRequest,
    onRequestAsyncHookHandler,
} from 'fastify';
import { Session } from '../schemas/session.js';
import { User } from '../schemas/user.js';
import { getBearerToken, hashToken } from '../utils/token.js';

declare module 'fastify' {
    interface FastifyRequest {
        // 인증된 요청에서만 값이 채워진다.
        userId: string;
    }
}

class HttpError extends Error {
    constructor(
        readonly statusCode: number,
        message: string,
    ) {
        super(message);
    }
}

// Bearer 토큰으로 세션을 찾아 request.userId에 로그인한 사용자 ID를 넣는다.
const authenticate: onRequestAsyncHookHandler = async (request) => {
    const token = getBearerToken(request.headers.authorization);
    if (!token) throw new HttpError(401, 'Authentication required');
    const session = await Session.findOne({ tokenHash: hashToken(token) });
    // TTL 삭제는 최대 1분 늦을 수 있어 만료 시각도 직접 확인한다.
    if (!session || session.expiresAt.getTime() <= Date.now() ||
        !(await User.exists({ _id: session.userId }))) {
        throw new HttpError(401, 'Invalid or expired token');
    }
    request.userId = String(session.userId);
};

// 이 함수를 호출한 컨텍스트와 그 하위 라우트에 인증을 적용한다.
export function requireAuth(app: FastifyInstance) {
    app.decorateRequest('userId', '');
    app.addHook('onRequest', authenticate);
}

// 요청에 담긴 userId가 로그인한 사용자 본인의 것인지 확인한다.
export function assertOwner(request: FastifyRequest, userId: string) {
    if (request.userId !== userId) throw new HttpError(403, 'Forbidden');
}

// 관리자 전용 API용. .env의 ADMIN_TOKEN과 x-admin-token 헤더가 같아야 한다.
export const requireAdmin: onRequestAsyncHookHandler = async (request) => {
    const expected = process.env['ADMIN_TOKEN'];
    const given = request.headers['x-admin-token'];
    if (!expected || typeof given !== 'string') {
        throw new HttpError(403, 'Forbidden');
    }
    const a = Buffer.from(given);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
        throw new HttpError(403, 'Forbidden');
    }
};
