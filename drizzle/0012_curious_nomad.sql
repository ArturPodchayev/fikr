CREATE TYPE "public"."able_attempt_status" AS ENUM('pending', 'passed', 'failed');--> statement-breakpoint
ALTER TYPE "public"."trust_level" ADD VALUE 'able';--> statement-breakpoint
CREATE TABLE "able_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"transaction_id" text NOT NULL,
	"attempt_id" text,
	"subject_hash" text NOT NULL,
	"status" "able_attempt_status" DEFAULT 'pending' NOT NULL,
	"error_code" integer,
	"channel" text DEFAULT 'web' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "able_attempts_transaction_id_unique" UNIQUE("transaction_id"),
	CONSTRAINT "able_attempts_attempt_id_unique" UNIQUE("attempt_id")
);
--> statement-breakpoint
ALTER TABLE "able_attempts" ADD CONSTRAINT "able_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;