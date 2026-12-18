CREATE TYPE "public"."complaint_kind" AS ENUM('case', 'signal');--> statement-breakpoint
ALTER TABLE "complaints" ADD COLUMN "kind" "complaint_kind" DEFAULT 'case' NOT NULL;