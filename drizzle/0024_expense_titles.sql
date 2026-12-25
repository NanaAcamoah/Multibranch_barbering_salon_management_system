ALTER TABLE "expenses" DROP CONSTRAINT "expenses_description_required";--> statement-breakpoint
DROP INDEX "expenses_category_date_idx";--> statement-breakpoint
ALTER TABLE "expenses" ALTER COLUMN "category_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ALTER COLUMN "description" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "title" text;--> statement-breakpoint
-- Retain the original category link for historical records, including names longer than 100.
UPDATE "expenses" AS e SET "title" = left(btrim(c."name"), 100)
FROM "expense_categories" AS c WHERE e."category_id" = c."id";--> statement-breakpoint
ALTER TABLE "expenses" ALTER COLUMN "title" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_valid_title" CHECK (btrim("expenses"."title") <> '' AND length("expenses"."title") <= 100);
