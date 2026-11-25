import { authorizedRequest } from '@/lib/api/authorizedRequest';
import type Notice from '../types/Notice';
import { parseNotice, parseNotices } from './schemas';

export async function getNotices(limit = 50, skip = 0): Promise<Notice[]> {
    const response = await authorizedRequest(`/notices?limit=${limit}&skip=${skip}`);

    return parseNotices(await response.json());
}

export async function getNotice(id: string): Promise<Notice> {
    const response = await authorizedRequest(`/notices/${encodeURIComponent(id)}`);

    return parseNotice(await response.json());
}
