import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';

const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
const DUMMY_SALT = Buffer.alloc(SALT_LENGTH);

function derive(password: string, salt: Buffer): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        scryptCallback(password, salt, KEY_LENGTH, (error, key) => {
            if (error) {
                reject(error);
                return;
            }
            resolve(key);
        });
    });
}

export async function hashPassword(password: string): Promise<string> {
    const salt = randomBytes(SALT_LENGTH);
    const key = await derive(password, salt);
    return `${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
    const [saltHex, keyHex] = stored.split(':');
    const validSalt = saltHex !== undefined && /^[\da-f]{32}$/i.test(saltHex);
    const validKey = keyHex !== undefined && /^[\da-f]{128}$/i.test(keyHex);
    const salt = validSalt ? Buffer.from(saltHex, 'hex') : DUMMY_SALT;
    const expected = validKey ? Buffer.from(keyHex, 'hex') : Buffer.alloc(KEY_LENGTH);
    const actual = await derive(password, salt);
    const matches = timingSafeEqual(expected, actual);

    return validSalt && validKey && matches;
}
