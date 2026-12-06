import type { AppConfig } from '../../config/env.js';
import type { AppDatabase } from '../../db/client.js';
import { createAppleStore } from './apple-store.js';
import { createGooglePushVerifier } from './google-push-auth.js';
import { createGoogleStore, parseServiceAccount } from './google-store.js';
import { createStoreRepository } from './store-repository.js';
import { createStorePurchaseService, type StoreMode } from './store-service.js';
import type { StorePlatform, StoreVerifier } from './store-types.js';

type StoreConfig = Pick<
    AppConfig,
    | 'STORE_PURCHASE_MODE'
    | 'APPLE_IAP_BUNDLE_ID'
    | 'APPLE_IAP_APP_ID'
    | 'GOOGLE_PLAY_PACKAGE_NAME'
    | 'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON'
    | 'GOOGLE_PLAY_RTDN_AUDIENCE'
    | 'GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT'
>;

// Builds the store purchase stack from the validated environment; undefined when disabled.
export function createStorePurchase(config: StoreConfig, db: AppDatabase) {
    if (config.STORE_PURCHASE_MODE === 'disabled') return undefined;
    const mode: StoreMode = config.STORE_PURCHASE_MODE;
    const verifiers: Partial<Record<StorePlatform, StoreVerifier>> = {};
    const decoders: Parameters<typeof createStorePurchaseService>[0]['decoders'] = {};

    if (config.APPLE_IAP_BUNDLE_ID) {
        const apple = createAppleStore({
            bundleId: config.APPLE_IAP_BUNDLE_ID,
            appAppleId: config.APPLE_IAP_APP_ID,
        });
        verifiers.ios = apple.verifier;
        decoders.apple = apple;
    }
    let googlePush: ReturnType<typeof createGooglePushVerifier> | undefined;
    if (config.GOOGLE_PLAY_PACKAGE_NAME && config.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON) {
        const google = createGoogleStore({
            packageName: config.GOOGLE_PLAY_PACKAGE_NAME,
            serviceAccount: parseServiceAccount(config.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON),
        });
        verifiers.android = google.verifier;
        decoders.google = google;
        if (config.GOOGLE_PLAY_RTDN_AUDIENCE && config.GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT) {
            googlePush = createGooglePushVerifier({
                audience: config.GOOGLE_PLAY_RTDN_AUDIENCE,
                serviceAccount: config.GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT,
            });
        }
    }
    if (!verifiers.ios && !verifiers.android) {
        throw new Error('Store purchase configuration is incomplete.');
    }

    return {
        stores: { ios: verifiers.ios !== undefined, android: verifiers.android !== undefined },
        storePurchase: {
            service: createStorePurchaseService({
                repository: createStoreRepository(db),
                verifiers,
                decoders,
                mode,
            }),
            notifications: { apple: verifiers.ios !== undefined, googlePush },
        },
    };
}
