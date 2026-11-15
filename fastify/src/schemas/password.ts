import mongoose, { Schema } from 'mongoose';
import { requiredRef, requiredString } from './common.js';

export const Password = mongoose.model(
    'Password',
    new Schema(
        {
            // 사용자당 비밀번호는 하나만 저장한다.
            userId: { ...requiredRef('User'), unique: true },
            // 평문이 아닌 해시값만 저장해야 한다. 기본 조회와 응답에서는 제외한다.
            password: { ...requiredString, select: false },
        },
        {
            versionKey: false,
            toJSON: {
                transform(_doc: unknown, ret: Record<string, unknown>) {
                    delete ret._id;
                    delete ret.password;
                    return ret;
                },
            },
        },
    ),
    'password',
);
