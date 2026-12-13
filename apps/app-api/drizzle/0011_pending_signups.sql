CREATE TABLE "pending_signups" (
	"email" varchar(254) PRIMARY KEY NOT NULL,
	"name" varchar(64) NOT NULL,
	"normalized_name" varchar(64) NOT NULL,
	"password_hash" varchar(255) NOT NULL,
	"code_hash" varchar(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pending_signups_name_not_empty" CHECK (length(trim("name")) > 0),
	CONSTRAINT "pending_signups_normalized_name_not_empty" CHECK (length(trim("normalized_name")) > 0)
);
--> statement-breakpoint
CREATE INDEX "pending_signups_expires_idx" ON "pending_signups" USING btree ("expires_at");
