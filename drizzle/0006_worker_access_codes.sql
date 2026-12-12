ALTER TABLE "worker_profiles" ADD COLUMN "access_code_hash" text;--> statement-breakpoint
ALTER TABLE "worker_profiles" ADD COLUMN "access_code_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "worker_profiles" ADD CONSTRAINT "worker_profiles_access_code_pair" CHECK (("worker_profiles"."access_code_hash" IS NULL) = ("worker_profiles"."access_code_expires_at" IS NULL));