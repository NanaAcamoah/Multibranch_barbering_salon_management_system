ALTER TABLE "worker_profiles" ADD COLUMN "guarantor_name" text;--> statement-breakpoint
ALTER TABLE "worker_profiles" ADD COLUMN "guarantor_phone_number" text;--> statement-breakpoint
ALTER TABLE "worker_profiles" ADD CONSTRAINT "worker_profiles_guarantor_pair" CHECK (("worker_profiles"."guarantor_name" IS NULL AND "worker_profiles"."guarantor_phone_number" IS NULL) OR
          (nullif(btrim("worker_profiles"."guarantor_name"), '') IS NOT NULL AND
           nullif(btrim("worker_profiles"."guarantor_phone_number"), '') IS NOT NULL));