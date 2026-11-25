import { z } from 'zod';

// 서버가 보내는 ISO 문자열을 Date로 바꾸고, 해석할 수 없는 값은 거부한다.
export const dateSchema = z.coerce.date().refine((value) => !Number.isNaN(value.getTime()));

// 검증에 실패하면 서버 응답 내용을 노출하지 않고 지정한 메시지로 오류를 던진다.
export function parseWith<T>(schema: z.ZodType<T>, message: string) {
    return (value: unknown): T => {
        const result = schema.safeParse(value);
        if (!result.success) throw new Error(message);
        return result.data;
    };
}
