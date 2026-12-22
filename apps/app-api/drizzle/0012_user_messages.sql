-- 일부 DB에는 이 변경이 기록 없이 먼저 적용돼 있어, 이미 있는 항목은 건너뛴다.
CREATE TABLE IF NOT EXISTS "user_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" varchar(200) NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "user_messages_title_not_empty" CHECK (length(trim("user_messages"."title")) > 0),
	CONSTRAINT "user_messages_content_not_empty" CHECK (length(trim("user_messages"."content")) > 0)
);
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "user_messages" ADD CONSTRAINT "user_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_messages_user_created_idx" ON "user_messages" USING btree ("user_id","created_at");