CREATE TYPE "public"."question_difficulty" AS ENUM('쉬움', '보통', '어려움');--> statement-breakpoint
CREATE TYPE "public"."coin_transaction_type" AS ENUM('charge', 'spend', 'reward', 'refund', 'adjustment');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending', 'succeeded', 'failed', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."alarm_history_result" AS ENUM('correct', 'wrong', 'giveup', 'coin_dismissed', 'insufficient_funds');--> statement-breakpoint
CREATE TYPE "public"."outbox_status" AS ENUM('pending', 'published');--> statement-breakpoint
CREATE TYPE "public"."alarm_session_status" AS ENUM('queued', 'ready', 'completed', 'failed', 'cancelled', 'expired');--> statement-breakpoint
CREATE TYPE "public"."generation_job_status" AS ENUM('queued', 'running', 'succeeded', 'failed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('user', 'admin');--> statement-breakpoint
CREATE TABLE "alarm_repeat_days" (
	"alarm_id" uuid NOT NULL,
	"weekday" smallint NOT NULL,
	CONSTRAINT "alarm_repeat_days_pk" PRIMARY KEY("alarm_id","weekday"),
	CONSTRAINT "alarm_repeat_days_weekday_valid" CHECK ("alarm_repeat_days"."weekday" BETWEEN 0 AND 6)
);
--> statement-breakpoint
CREATE TABLE "alarms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"time" time NOT NULL,
	"timezone" varchar(64) DEFAULT 'Asia/Seoul' NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"memo" varchar(30),
	"study_prompt" varchar(50) NOT NULL,
	"difficulty" "question_difficulty" DEFAULT '보통' NOT NULL,
	"revision" smallint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "alarms_study_prompt_not_empty" CHECK (length(trim("alarms"."study_prompt")) > 0),
	CONSTRAINT "alarms_revision_positive" CHECK ("alarms"."revision" > 0)
);
--> statement-breakpoint
CREATE TABLE "coin_accounts" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"balance" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coin_accounts_balance_nonnegative" CHECK ("coin_accounts"."balance" >= 0),
	CONSTRAINT "coin_accounts_balance_bounded" CHECK ("coin_accounts"."balance" <= 1000000000)
);
--> statement-breakpoint
CREATE TABLE "coin_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"type" "coin_transaction_type" NOT NULL,
	"description" varchar(200) NOT NULL,
	"idempotency_key" varchar(128) NOT NULL,
	"source_type" varchar(40),
	"source_id" uuid,
	"balance_after" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coin_transactions_user_key_uq" UNIQUE("user_id","idempotency_key"),
	CONSTRAINT "coin_transactions_amount_nonzero" CHECK ("coin_transactions"."amount" <> 0),
	CONSTRAINT "coin_transactions_balance_nonnegative" CHECK ("coin_transactions"."balance_after" >= 0),
	CONSTRAINT "coin_transactions_description_not_empty" CHECK (length(trim("coin_transactions"."description")) > 0)
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" varchar(40) NOT NULL,
	"provider_transaction_id" varchar(200),
	"product_id" varchar(80) NOT NULL,
	"price_minor" integer NOT NULL,
	"coin_amount" bigint NOT NULL,
	"status" "payment_status" DEFAULT 'pending' NOT NULL,
	"idempotency_key" varchar(128) NOT NULL,
	"coin_transaction_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_user_key_uq" UNIQUE("user_id","idempotency_key"),
	CONSTRAINT "payments_price_nonnegative" CHECK ("payments"."price_minor" >= 0),
	CONSTRAINT "payments_coin_amount_positive" CHECK ("payments"."coin_amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "question_attempt_rewards" (
	"question_attempt_id" uuid PRIMARY KEY NOT NULL,
	"coin_transaction_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "question_attempt_rewards_coin_transaction_id_unique" UNIQUE("coin_transaction_id")
);
--> statement-breakpoint
CREATE TABLE "alarm_histories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"alarm_id" uuid,
	"question_id" uuid,
	"question_attempt_id" uuid,
	"result" "alarm_history_result" NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alarm_histories_question_attempt_id_unique" UNIQUE("question_attempt_id"),
	CONSTRAINT "alarm_histories_completion_after_start" CHECK ("alarm_histories"."completed_at" >= "alarm_histories"."started_at")
);
--> statement-breakpoint
CREATE TABLE "notices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(200) NOT NULL,
	"content" text NOT NULL,
	"is_pinned" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "notices_title_not_empty" CHECK (length(trim("notices"."title")) > 0),
	CONSTRAINT "notices_content_not_empty" CHECK (length(trim("notices"."content")) > 0)
);
--> statement-breakpoint
CREATE TABLE "outbox_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"topic" varchar(100) NOT NULL,
	"aggregate_type" varchar(80) NOT NULL,
	"aggregate_id" uuid NOT NULL,
	"dedupe_key" varchar(160) NOT NULL,
	"payload" jsonb NOT NULL,
	"status" "outbox_status" DEFAULT 'pending' NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outbox_events_dedupe_key_unique" UNIQUE("dedupe_key"),
	CONSTRAINT "outbox_events_attempt_count_nonnegative" CHECK ("outbox_events"."attempt_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "alarm_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"alarm_id" uuid NOT NULL,
	"generation_job_id" uuid NOT NULL,
	"question_id" uuid,
	"idempotency_key" varchar(128) NOT NULL,
	"status" "alarm_session_status" DEFAULT 'queued' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "alarm_sessions_generation_job_uq" UNIQUE("generation_job_id"),
	CONSTRAINT "alarm_sessions_user_key_uq" UNIQUE("user_id","idempotency_key"),
	CONSTRAINT "alarm_sessions_completion_after_start" CHECK ("alarm_sessions"."completed_at" IS NULL OR "alarm_sessions"."completed_at" >= "alarm_sessions"."started_at")
);
--> statement-breakpoint
CREATE TABLE "question_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"alarm_session_id" uuid,
	"submitted_answer" text NOT NULL,
	"is_correct" boolean NOT NULL,
	"solved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"solve_time_seconds" integer NOT NULL,
	"idempotency_key" varchar(128) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "question_attempts_user_key_uq" UNIQUE("user_id","idempotency_key"),
	CONSTRAINT "question_attempts_answer_not_empty" CHECK (length(trim("question_attempts"."submitted_answer")) > 0),
	CONSTRAINT "question_attempts_solve_time_nonnegative" CHECK ("question_attempts"."solve_time_seconds" >= 0)
);
--> statement-breakpoint
CREATE TABLE "question_generation_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"alarm_id" uuid,
	"idempotency_key" varchar(128) NOT NULL,
	"request_hash" varchar(64) NOT NULL,
	"prompt_snapshot" varchar(50) NOT NULL,
	"difficulty_snapshot" "question_difficulty" NOT NULL,
	"status" "generation_job_status" DEFAULT 'queued' NOT NULL,
	"attempt_count" smallint DEFAULT 0 NOT NULL,
	"failure_code" varchar(64),
	"provider_usage" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "question_generation_jobs_user_key_uq" UNIQUE("user_id","idempotency_key"),
	CONSTRAINT "question_generation_jobs_attempt_count_valid" CHECK ("question_generation_jobs"."attempt_count" >= 0),
	CONSTRAINT "question_generation_jobs_prompt_not_empty" CHECK (length(trim("question_generation_jobs"."prompt_snapshot")) > 0)
);
--> statement-breakpoint
CREATE TABLE "question_reward_claims" (
	"user_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"question_attempt_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "question_reward_claims_user_question_pk" PRIMARY KEY("user_id","question_id"),
	CONSTRAINT "question_reward_claims_question_attempt_id_unique" UNIQUE("question_attempt_id")
);
--> statement-breakpoint
CREATE TABLE "questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid,
	"generation_job_id" uuid,
	"topic" varchar(100) NOT NULL,
	"prompt" varchar(50) NOT NULL,
	"question" text NOT NULL,
	"selections" jsonb NOT NULL,
	"answer" text NOT NULL,
	"explanation" text NOT NULL,
	"difficulty" "question_difficulty" NOT NULL,
	"validation_summary" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "questions_topic_not_empty" CHECK (length(trim("questions"."topic")) > 0),
	CONSTRAINT "questions_prompt_not_empty" CHECK (length(trim("questions"."prompt")) > 0),
	CONSTRAINT "questions_question_not_empty" CHECK (length(trim("questions"."question")) > 0),
	CONSTRAINT "questions_selections_array" CHECK (jsonb_typeof("questions"."selections") = 'array' AND jsonb_array_length("questions"."selections") >= 2),
	CONSTRAINT "questions_answer_is_selection" CHECK ("questions"."selections" ? "questions"."answer")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"theme" varchar(16) DEFAULT 'system' NOT NULL,
	"font_size" varchar(16) DEFAULT 'medium' NOT NULL,
	"language" varchar(16) DEFAULT 'ko' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_settings_theme_valid" CHECK ("user_settings"."theme" IN ('system', 'dark', 'light')),
	CONSTRAINT "user_settings_font_size_valid" CHECK ("user_settings"."font_size" IN ('medium', 'large'))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(64) NOT NULL,
	"normalized_name" varchar(64) NOT NULL,
	"email" varchar(254),
	"password_hash" varchar(255) NOT NULL,
	"role" "user_role" DEFAULT 'user' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "users_name_not_empty" CHECK (length(trim("users"."name")) > 0),
	CONSTRAINT "users_normalized_name_not_empty" CHECK (length(trim("users"."normalized_name")) > 0)
);
--> statement-breakpoint
ALTER TABLE "alarm_repeat_days" ADD CONSTRAINT "alarm_repeat_days_alarm_id_alarms_id_fk" FOREIGN KEY ("alarm_id") REFERENCES "public"."alarms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarms" ADD CONSTRAINT "alarms_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coin_accounts" ADD CONSTRAINT "coin_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coin_transactions" ADD CONSTRAINT "coin_transactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_coin_transaction_id_coin_transactions_id_fk" FOREIGN KEY ("coin_transaction_id") REFERENCES "public"."coin_transactions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_attempt_rewards" ADD CONSTRAINT "question_attempt_rewards_question_attempt_id_question_attempts_id_fk" FOREIGN KEY ("question_attempt_id") REFERENCES "public"."question_attempts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_attempt_rewards" ADD CONSTRAINT "question_attempt_rewards_coin_transaction_id_coin_transactions_id_fk" FOREIGN KEY ("coin_transaction_id") REFERENCES "public"."coin_transactions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarm_histories" ADD CONSTRAINT "alarm_histories_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarm_histories" ADD CONSTRAINT "alarm_histories_alarm_id_alarms_id_fk" FOREIGN KEY ("alarm_id") REFERENCES "public"."alarms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarm_histories" ADD CONSTRAINT "alarm_histories_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarm_histories" ADD CONSTRAINT "alarm_histories_question_attempt_id_question_attempts_id_fk" FOREIGN KEY ("question_attempt_id") REFERENCES "public"."question_attempts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarm_sessions" ADD CONSTRAINT "alarm_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarm_sessions" ADD CONSTRAINT "alarm_sessions_alarm_id_alarms_id_fk" FOREIGN KEY ("alarm_id") REFERENCES "public"."alarms"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarm_sessions" ADD CONSTRAINT "alarm_sessions_generation_job_id_question_generation_jobs_id_fk" FOREIGN KEY ("generation_job_id") REFERENCES "public"."question_generation_jobs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarm_sessions" ADD CONSTRAINT "alarm_sessions_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_attempts" ADD CONSTRAINT "question_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_attempts" ADD CONSTRAINT "question_attempts_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_attempts" ADD CONSTRAINT "question_attempts_alarm_session_id_alarm_sessions_id_fk" FOREIGN KEY ("alarm_session_id") REFERENCES "public"."alarm_sessions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_generation_jobs" ADD CONSTRAINT "question_generation_jobs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_generation_jobs" ADD CONSTRAINT "question_generation_jobs_alarm_id_alarms_id_fk" FOREIGN KEY ("alarm_id") REFERENCES "public"."alarms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_reward_claims" ADD CONSTRAINT "question_reward_claims_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_reward_claims" ADD CONSTRAINT "question_reward_claims_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_reward_claims" ADD CONSTRAINT "question_reward_claims_question_attempt_id_question_attempts_id_fk" FOREIGN KEY ("question_attempt_id") REFERENCES "public"."question_attempts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_generation_job_id_question_generation_jobs_id_fk" FOREIGN KEY ("generation_job_id") REFERENCES "public"."question_generation_jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "alarms_user_updated_idx" ON "alarms" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "coin_transactions_source_uq" ON "coin_transactions" USING btree ("source_type","source_id") WHERE "coin_transactions"."source_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "coin_transactions_user_created_idx" ON "coin_transactions" USING btree ("user_id","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_provider_transaction_uq" ON "payments" USING btree ("provider","provider_transaction_id") WHERE "payments"."provider_transaction_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "payments_coin_transaction_uq" ON "payments" USING btree ("coin_transaction_id") WHERE "payments"."coin_transaction_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "payments_user_created_idx" ON "payments" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "alarm_histories_user_started_idx" ON "alarm_histories" USING btree ("user_id","started_at","id");--> statement-breakpoint
CREATE INDEX "notices_pinned_created_idx" ON "notices" USING btree ("is_pinned","created_at");--> statement-breakpoint
CREATE INDEX "outbox_events_pending_idx" ON "outbox_events" USING btree ("status","available_at");--> statement-breakpoint
CREATE INDEX "alarm_sessions_user_started_idx" ON "alarm_sessions" USING btree ("user_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "question_attempts_alarm_session_uq" ON "question_attempts" USING btree ("alarm_session_id") WHERE "question_attempts"."alarm_session_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "question_attempts_user_solved_idx" ON "question_attempts" USING btree ("user_id","solved_at","id");--> statement-breakpoint
CREATE INDEX "question_generation_jobs_status_created_idx" ON "question_generation_jobs" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "question_generation_jobs_user_created_idx" ON "question_generation_jobs" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "questions_generation_job_uq" ON "questions" USING btree ("generation_job_id") WHERE "questions"."generation_job_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "questions_created_idx" ON "questions" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "questions_owner_created_idx" ON "questions" USING btree ("owner_user_id","created_at");--> statement-breakpoint
CREATE INDEX "sessions_user_expires_idx" ON "sessions" USING btree ("user_id","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "users_normalized_name_uq" ON "users" USING btree ("normalized_name");--> statement-breakpoint
CREATE UNIQUE INDEX "users_active_email_uq" ON "users" USING btree (lower("email")) WHERE "users"."email" IS NOT NULL AND "users"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "users_deleted_at_idx" ON "users" USING btree ("deleted_at");