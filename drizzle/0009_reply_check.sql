ALTER TABLE "messages" ADD COLUMN "check" jsonb;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "promised_until" date;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "promise_kept" boolean;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "promise_answered_at" timestamp with time zone;