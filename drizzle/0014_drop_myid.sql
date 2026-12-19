-- MyID убран из продукта целиком: демо-проверок не остаётся.
-- Значение 'myid' в типе trust_level физически не удаляем (Postgres не умеет
-- убирать значения enum), код его больше не выдаёт.

DELETE FROM "identity_verifications" WHERE "provider" IN ('myid', 'oneid');
--> statement-breakpoint
UPDATE "users" SET "trust_level" = 'phone'
 WHERE "trust_level" = 'myid'
   AND EXISTS (
     SELECT 1 FROM "identity_verifications" v
      WHERE v."user_id" = "users"."id"
        AND v."provider" IN ('telegram_phone', 'telegram_oidc')
        AND v."subject" LIKE '+998%'
   );
--> statement-breakpoint
UPDATE "users" SET "trust_level" = 'telegram' WHERE "trust_level" = 'myid';
--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN IF EXISTS "trust_demo";
