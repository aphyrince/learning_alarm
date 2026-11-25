import { z } from 'zod';
import { dateSchema, parseWith } from '@/lib/api/schema';
import type Notice from '../types/Notice';

const noticeSchema = z.object({
    id: z.string(),
    title: z.string(),
    content: z.string(),
    createdAt: dateSchema,
    isPinned: z.boolean(),
});

export const parseNotice = parseWith<Notice>(noticeSchema, '유효하지 않은 공지 응답입니다.');
export const parseNotices = parseWith<Notice[]>(
    z.array(noticeSchema),
    '유효하지 않은 공지 목록 응답입니다.',
);
