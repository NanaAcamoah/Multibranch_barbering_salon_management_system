ALTER TABLE "worker_profiles" ADD COLUMN "worker_initials" text;--> statement-breakpoint
ALTER TABLE "worker_profiles" ADD COLUMN "legacy_worker_id" text;--> statement-breakpoint
UPDATE "worker_profiles"
SET "worker_initials" = (
  SELECT upper(string_agg(substring(part FROM '[[:alpha:]]'), '' ORDER BY position))
  FROM regexp_split_to_table(normalize("full_name"), '[[:space:]-]+') WITH ORDINALITY AS parts(part, position)
),
"legacy_worker_id" = 'EG-' || lpad("worker_number"::text, 4, '0');--> statement-breakpoint
ALTER TABLE "worker_profiles" ALTER COLUMN "worker_initials" SET NOT NULL;
