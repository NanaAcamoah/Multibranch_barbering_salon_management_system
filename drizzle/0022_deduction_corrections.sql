ALTER TABLE "barber_deductions" ADD COLUMN "voided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "barber_deductions" ADD COLUMN "voided_by" uuid;--> statement-breakpoint
ALTER TABLE "barber_deductions" ADD COLUMN "void_reason" text;--> statement-breakpoint
ALTER TABLE "barber_deductions" ADD COLUMN "replaces_id" uuid;--> statement-breakpoint
ALTER TABLE "barber_deductions" ADD CONSTRAINT "barber_deductions_voided_by_users_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "barber_deductions" ADD CONSTRAINT "barber_deductions_replaces_id_barber_deductions_id_fk" FOREIGN KEY ("replaces_id") REFERENCES "public"."barber_deductions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "barber_deductions" ADD CONSTRAINT "barber_deductions_replaces_id_unique" UNIQUE("replaces_id");--> statement-breakpoint
ALTER TABLE "barber_deductions" ADD CONSTRAINT "barber_deductions_replacement" CHECK ("barber_deductions"."replaces_id" IS NULL OR ("barber_deductions"."id" <> "barber_deductions"."replaces_id" AND "barber_deductions"."recorded_by" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "barber_deductions" ADD CONSTRAINT "barber_deductions_void_details" CHECK (
      ("barber_deductions"."voided_at" IS NULL AND "barber_deductions"."voided_by" IS NULL AND "barber_deductions"."void_reason" IS NULL)
      OR ("barber_deductions"."voided_at" IS NOT NULL AND "barber_deductions"."voided_by" IS NOT NULL AND nullif(btrim("barber_deductions"."void_reason"), '') IS NOT NULL));