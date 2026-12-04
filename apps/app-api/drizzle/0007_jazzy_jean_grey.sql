CREATE TABLE "question_request_prices" (
	"id" uuid PRIMARY KEY DEFAULT '00000000-0000-4000-8000-000000000001'::uuid NOT NULL,
	"price" integer NOT NULL,
	"penalty" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "question_request_prices_singleton" CHECK ("question_request_prices"."id" = '00000000-0000-4000-8000-000000000001'::uuid),
	CONSTRAINT "question_request_prices_price_valid" CHECK ("question_request_prices"."price" >= 1 AND "question_request_prices"."price" <= 1000000),
	CONSTRAINT "question_request_prices_penalty_valid" CHECK ("question_request_prices"."penalty" >= 1 AND "question_request_prices"."penalty" <= 1000000)
);
--> statement-breakpoint
INSERT INTO "question_request_prices" ("price", "penalty") VALUES (1, 1);
