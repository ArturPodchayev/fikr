CREATE TYPE "public"."trust_level" AS ENUM('telegram', 'phone', 'myid');--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "trust_level" "trust_level" DEFAULT 'telegram' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "trust_demo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Бэкфилл: подтверждённый в боте или через Telegram +998 → phone.
UPDATE "users" SET "trust_level" = 'phone'
WHERE "id" IN (
  SELECT "user_id" FROM "identity_verifications"
  WHERE "provider" IN ('telegram_phone', 'telegram_oidc') AND "subject" LIKE '+998%'
);
