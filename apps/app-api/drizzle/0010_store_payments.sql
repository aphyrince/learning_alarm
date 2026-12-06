-- Replaces the RevenueCat-specific storage names with store-agnostic ones. Existing rows are kept:
-- provider strings such as 'revenuecat:SANDBOX:APP_STORE' on old payments remain valid text.
ALTER TABLE "revenuecat_events" RENAME TO "store_events";--> statement-breakpoint
ALTER TABLE "store_events" RENAME CONSTRAINT "revenuecat_events_pkey" TO "store_events_pkey";--> statement-breakpoint
ALTER TABLE "store_events" RENAME CONSTRAINT "revenuecat_events_status_valid" TO "store_events_status_valid";--> statement-breakpoint
ALTER INDEX "revenuecat_events_status_created_idx" RENAME TO "store_events_status_created_idx";--> statement-breakpoint
ALTER INDEX "revenuecat_events_transaction_idx" RENAME TO "store_events_transaction_idx";--> statement-breakpoint
ALTER TABLE "refund_reviews" RENAME CONSTRAINT "refund_reviews_event_id_revenuecat_events_event_id_fk" TO "refund_reviews_event_id_store_events_event_id_fk";--> statement-breakpoint
ALTER TABLE "payments" RENAME COLUMN "revenuecat_app_user_id" TO "store_account_ref";