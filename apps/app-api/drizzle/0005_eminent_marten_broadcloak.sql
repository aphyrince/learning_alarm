CREATE TYPE "public"."question_content_difficulty" AS ENUM('쉬움', '보통', '어려움', '커스텀');--> statement-breakpoint
CREATE TABLE "question_recommendations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"request_id" varchar(128) NOT NULL,
	"request_hash" varchar(64) NOT NULL,
	"tags" jsonb NOT NULL,
	"question_id" uuid,
	"generation_job_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "question_recommendations_user_request_uq" UNIQUE("user_id","request_id"),
	CONSTRAINT "question_recommendations_user_question_uq" UNIQUE("user_id","question_id"),
	CONSTRAINT "question_recommendations_job_uq" UNIQUE("generation_job_id"),
	CONSTRAINT "question_recommendations_target_present" CHECK ("question_recommendations"."question_id" IS NOT NULL OR "question_recommendations"."generation_job_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "question_tags" (
	"question_id" uuid NOT NULL,
	"tag" varchar(32) NOT NULL,
	CONSTRAINT "question_tags_pk" PRIMARY KEY("question_id","tag")
);
--> statement-breakpoint
ALTER TABLE "question_generation_jobs" ALTER COLUMN "difficulty_snapshot" SET DATA TYPE "public"."question_content_difficulty" USING "difficulty_snapshot"::text::"public"."question_content_difficulty";--> statement-breakpoint
ALTER TABLE "questions" ALTER COLUMN "difficulty" SET DATA TYPE "public"."question_content_difficulty" USING "difficulty"::text::"public"."question_content_difficulty";--> statement-breakpoint
ALTER TABLE "question_generation_jobs" ADD COLUMN "custom_difficulty_snapshot" varchar(200);--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "custom_difficulty" varchar(200);--> statement-breakpoint
ALTER TABLE "question_recommendations" ADD CONSTRAINT "question_recommendations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_recommendations" ADD CONSTRAINT "question_recommendations_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_recommendations" ADD CONSTRAINT "question_recommendations_generation_job_id_question_generation_jobs_id_fk" FOREIGN KEY ("generation_job_id") REFERENCES "public"."question_generation_jobs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_tags" ADD CONSTRAINT "question_tags_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "question_recommendations_user_created_idx" ON "question_recommendations" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "question_tags_tag_idx" ON "question_tags" USING btree ("tag","question_id");--> statement-breakpoint
ALTER TABLE "question_generation_jobs" ADD CONSTRAINT "question_generation_jobs_custom_difficulty_valid" CHECK (("question_generation_jobs"."difficulty_snapshot"::text = '커스텀' AND "question_generation_jobs"."custom_difficulty_snapshot" IS NOT NULL AND length(trim("question_generation_jobs"."custom_difficulty_snapshot")) > 0) OR ("question_generation_jobs"."difficulty_snapshot"::text <> '커스텀' AND "question_generation_jobs"."custom_difficulty_snapshot" IS NULL));--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_custom_difficulty_valid" CHECK (("questions"."difficulty"::text = '커스텀' AND "questions"."custom_difficulty" IS NOT NULL AND length(trim("questions"."custom_difficulty")) > 0) OR ("questions"."difficulty"::text <> '커스텀' AND "questions"."custom_difficulty" IS NULL));