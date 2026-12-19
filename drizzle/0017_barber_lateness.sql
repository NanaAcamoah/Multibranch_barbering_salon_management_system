CREATE TABLE "barber_deductions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"barber_id" uuid NOT NULL,
	"attendance_id" uuid NOT NULL,
	"effective_date" date NOT NULL,
	"reason" text NOT NULL,
	"start_time" timestamp with time zone NOT NULL,
	"minutes_late" integer NOT NULL,
	"rate_pesewas" integer NOT NULL,
	"amount_pesewas" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "barber_deductions_attendance_id_unique" UNIQUE("attendance_id"),
	CONSTRAINT "barber_deductions_reason_required" CHECK (btrim("barber_deductions"."reason") <> ''),
	CONSTRAINT "barber_deductions_lateness" CHECK (
      "barber_deductions"."minutes_late" > 0 AND "barber_deductions"."rate_pesewas" > 0
      AND "barber_deductions"."amount_pesewas" = "barber_deductions"."minutes_late" * "barber_deductions"."rate_pesewas")
);
--> statement-breakpoint
ALTER TABLE "barber_deductions" ADD CONSTRAINT "barber_deductions_barber_id_barber_profiles_user_id_fk" FOREIGN KEY ("barber_id") REFERENCES "public"."barber_profiles"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "barber_deductions" ADD CONSTRAINT "barber_deductions_attendance_id_attendance_id_fk" FOREIGN KEY ("attendance_id") REFERENCES "public"."attendance"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "barber_deductions_barber_date_idx" ON "barber_deductions" USING btree ("barber_id","effective_date");