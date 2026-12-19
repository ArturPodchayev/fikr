-- Скриншот как доказательство: ПДн закрашены до сохранения, рядом — прочитанные факты.
ALTER TABLE "complaint_attachments" ADD COLUMN IF NOT EXISTS "redacted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "complaint_attachments" ADD COLUMN IF NOT EXISTS "facts" jsonb;
