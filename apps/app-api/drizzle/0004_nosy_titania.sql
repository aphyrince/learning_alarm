CREATE TABLE "admin_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"action" varchar(80) NOT NULL,
	"target_type" varchar(80) NOT NULL,
	"target_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"details" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_audit_logs_reason_not_empty" CHECK (length(trim("admin_audit_logs"."reason")) > 0)
);
--> statement-breakpoint
CREATE TABLE "coin_product_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text NOT NULL,
	"coin_amount" bigint NOT NULL,
	"apple_product_id" varchar(255),
	"google_product_id" varchar(255),
	"is_active" boolean DEFAULT false NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"valid_from" timestamp with time zone NOT NULL,
	"valid_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coin_product_versions_product_start_uq" UNIQUE("product_id","valid_from"),
	CONSTRAINT "coin_product_versions_name_not_empty" CHECK (length(trim("coin_product_versions"."name")) > 0),
	CONSTRAINT "coin_product_versions_amount_positive" CHECK ("coin_product_versions"."coin_amount" > 0),
	CONSTRAINT "coin_product_versions_valid_interval" CHECK ("coin_product_versions"."valid_until" IS NULL OR "coin_product_versions"."valid_until" > "coin_product_versions"."valid_from")
);
--> statement-breakpoint
CREATE TABLE "coin_products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_code" varchar(80) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coin_products_product_code_unique" UNIQUE("product_code"),
	CONSTRAINT "coin_products_code_not_empty" CHECK (length(trim("coin_products"."product_code")) > 0)
);
--> statement-breakpoint
CREATE TABLE "refund_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid NOT NULL,
	"event_id" varchar(255) NOT NULL,
	"refund_coins" bigint NOT NULL,
	"balance_at_refund" bigint NOT NULL,
	"recovered_coins" bigint DEFAULT 0 NOT NULL,
	"status" varchar(24) NOT NULL,
	"reviewed_by" uuid,
	"review_reason" text,
	"reviewed_at" timestamp with time zone,
	"coin_transaction_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refund_reviews_payment_id_unique" UNIQUE("payment_id"),
	CONSTRAINT "refund_reviews_coin_transaction_id_unique" UNIQUE("coin_transaction_id"),
	CONSTRAINT "refund_reviews_amount_positive" CHECK ("refund_reviews"."refund_coins" > 0),
	CONSTRAINT "refund_reviews_balance_nonnegative" CHECK ("refund_reviews"."balance_at_refund" >= 0),
	CONSTRAINT "refund_reviews_recovered_valid" CHECK ("refund_reviews"."recovered_coins" >= 0 AND "refund_reviews"."recovered_coins" <= "refund_reviews"."refund_coins"),
	CONSTRAINT "refund_reviews_status_valid" CHECK ("refund_reviews"."status" IN ('pending', 'approved', 'rejected', 'automatic', 'reversed'))
);
--> statement-breakpoint
CREATE TABLE "revenuecat_events" (
	"event_id" varchar(255) PRIMARY KEY NOT NULL,
	"event_type" varchar(100) NOT NULL,
	"environment" varchar(32),
	"store" varchar(32),
	"transaction_id" varchar(255),
	"event_at" timestamp with time zone NOT NULL,
	"payload" jsonb NOT NULL,
	"status" varchar(24) NOT NULL,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "revenuecat_events_status_valid" CHECK ("revenuecat_events"."status" IN ('pending', 'processed', 'review', 'ignored'))
);
--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "price_minor" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "product_name" varchar(120);--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "store_product_id" varchar(255);--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "store" varchar(32);--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "currency" varchar(3);--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "revenuecat_app_user_id" varchar(255);--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "environment" varchar(32);--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "purchased_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coin_product_versions" ADD CONSTRAINT "coin_product_versions_product_id_coin_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."coin_products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_reviews" ADD CONSTRAINT "refund_reviews_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_reviews" ADD CONSTRAINT "refund_reviews_event_id_revenuecat_events_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."revenuecat_events"("event_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_reviews" ADD CONSTRAINT "refund_reviews_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_reviews" ADD CONSTRAINT "refund_reviews_coin_transaction_id_coin_transactions_id_fk" FOREIGN KEY ("coin_transaction_id") REFERENCES "public"."coin_transactions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_audit_logs_target_idx" ON "admin_audit_logs" USING btree ("target_type","target_id","created_at");--> statement-breakpoint
CREATE INDEX "admin_audit_logs_actor_idx" ON "admin_audit_logs" USING btree ("actor_user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "coin_product_versions_current_uq" ON "coin_product_versions" USING btree ("product_id") WHERE "coin_product_versions"."valid_until" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "coin_product_versions_current_apple_uq" ON "coin_product_versions" USING btree ("apple_product_id") WHERE "coin_product_versions"."valid_until" IS NULL AND "coin_product_versions"."apple_product_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "coin_product_versions_current_google_uq" ON "coin_product_versions" USING btree ("google_product_id") WHERE "coin_product_versions"."valid_until" IS NULL AND "coin_product_versions"."google_product_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "coin_product_versions_validity_idx" ON "coin_product_versions" USING btree ("product_id","valid_from");--> statement-breakpoint
CREATE INDEX "refund_reviews_status_created_idx" ON "refund_reviews" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "revenuecat_events_status_created_idx" ON "revenuecat_events" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "revenuecat_events_transaction_idx" ON "revenuecat_events" USING btree ("store","transaction_id");