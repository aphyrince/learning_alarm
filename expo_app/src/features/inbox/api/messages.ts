import { z } from 'zod';
import { authorizedRequest } from '@/lib/api/authorizedRequest';
import { dateSchema, parseWith } from '@/lib/api/schema';

export interface UserMessage {
    id: string;
    title: string;
    content: string;
    createdAt: Date;
}

const messageSchema = z.object({
    id: z.string(),
    title: z.string(),
    content: z.string(),
    createdAt: dateSchema,
});

export const parseMessages = parseWith<UserMessage[]>(
    z.array(messageSchema),
    '유효하지 않은 메시지 목록 응답입니다.',
);

// 운영자가 이 사용자에게 보낸 개별 메시지.
export async function getMessages(limit = 50): Promise<UserMessage[]> {
    const response = await authorizedRequest(`/v1/messages?limit=${limit}`);
    return parseMessages(await response.json());
}
