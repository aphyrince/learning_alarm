import { z } from 'zod';
import type Notice from '../types/Notice';

const noticeSchema = z.object({
    id: z.string(),
    title: z.string(),
    content: z.string(),
    createdAt: z.coerce.date().refine((value) => !Number.isNaN(value.getTime())),
    isPinned: z.boolean(),
});

export function parseNotice(value: unknown): Notice {
    const result = noticeSchema.safeParse(value);
    if (!result.success) throw new Error('유효하지 않은 공지 응답입니다.');
    return result.data;
}

export function parseNotices(value: unknown): Notice[] {
    const result = z.array(noticeSchema).safeParse(value);
    if (!result.success) throw new Error('유효하지 않은 공지 목록 응답입니다.');
    return result.data;
}
