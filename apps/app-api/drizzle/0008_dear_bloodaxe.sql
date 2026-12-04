CREATE TABLE "question_preparations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"local_alarm_id" uuid NOT NULL,
	"request_id" varchar(128) NOT NULL,
	"request_hash" varchar(64) NOT NULL,
	"request_price" integer NOT NULL,
	"penalty" integer NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"recommendation_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "question_preparations_user_request_uq" UNIQUE("user_id","request_id"),
	CONSTRAINT "question_preparations_price_positive" CHECK ("question_preparations"."request_price" > 0 AND "question_preparations"."penalty" > 0),
	CONSTRAINT "question_preparations_status_valid" CHECK ("question_preparations"."status" IN ('pending', 'ready', 'in_progress', 'settled', 'failed', 'cancelled')),
	CONSTRAINT "question_preparations_ready_has_recommendation" CHECK ("question_preparations"."status" NOT IN ('ready', 'in_progress', 'settled') OR "question_preparations"."recommendation_id" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "question_preparations" ADD CONSTRAINT "question_preparations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_preparations" ADD CONSTRAINT "question_preparations_recommendation_id_question_recommendations_id_fk" FOREIGN KEY ("recommendation_id") REFERENCES "public"."question_recommendations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "question_preparations_open_alarm_uq" ON "question_preparations" USING btree ("user_id","local_alarm_id") WHERE "question_preparations"."status" IN ('pending', 'ready');--> statement-breakpoint
CREATE UNIQUE INDEX "question_preparations_recommendation_uq" ON "question_preparations" USING btree ("recommendation_id") WHERE "question_preparations"."recommendation_id" IS NOT NULL;