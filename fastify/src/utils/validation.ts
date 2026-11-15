import { z } from 'zod';

// ObjectId를 소문자로 통일해 저장 및 조회에 같은 문자열을 사용한다.
export const id = z
    .string()
    .regex(/^[0-9a-fA-F]{24}$/)
    .transform((value) => value.toLowerCase());
export const text = z.string().trim().min(1);
export const date = z.iso.datetime({ offset: true });
export const userQuery = z.object({ userId: id }).strict();
export const params = z.object({ id }).strict();
// 쿼리 문자열을 숫자로 변환하고 한 번에 조회하는 항목 수를 제한한다.
const page = {
    limit: z.coerce.number().int().min(1).max(100).default(50),
    skip: z.coerce.number().int().min(0).default(0),
};
export const pageQuery = z.object(page).strict();
export const userPageQuery = z.object({ userId: id, ...page }).strict();
