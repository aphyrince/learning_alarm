import { Schema } from 'mongoose';

export const options = {
    versionKey: false as const,
    toJSON: {
        transform(_doc: unknown, ret: Record<string, unknown>) {
            // MongoDB의 _id를 앱 타입에 맞는 문자열 id로 변환한다.
            ret.id = String(ret._id);
            delete ret._id;
            return ret;
        },
    },
};
export const requiredString = { type: String, required: true };
// 다른 컬렉션의 _id를 참조하는 필수 컬럼. populate()로 참조 문서를 불러올 수 있다.
export const requiredRef = (model: string) => ({
    type: Schema.Types.ObjectId,
    ref: model,
    required: true,
});
export const requiredDate = { type: Date, required: true };
export const createdAt = { type: Date, required: true, default: Date.now };
