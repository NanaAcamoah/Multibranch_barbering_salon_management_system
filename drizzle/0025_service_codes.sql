ALTER TABLE "services" ADD COLUMN "code" text;--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_code_unique" UNIQUE("code");--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_normalized_code" CHECK ("services"."code" <> '' AND "services"."code" = upper(btrim("services"."code")));