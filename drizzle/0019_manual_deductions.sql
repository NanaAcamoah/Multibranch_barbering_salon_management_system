ALTER TABLE "barber_deductions" DROP CONSTRAINT "barber_deductions_lateness";--> statement-breakpoint
ALTER TABLE "barber_deductions" ALTER COLUMN "attendance_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "barber_deductions" ALTER COLUMN "start_time" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "barber_deductions" ALTER COLUMN "minutes_late" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "barber_deductions" ALTER COLUMN "rate_pesewas" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "barber_deductions" ADD COLUMN "recorded_by" uuid;--> statement-breakpoint
ALTER TABLE "barber_deductions" ADD CONSTRAINT "barber_deductions_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "barber_deductions" ADD CONSTRAINT "barber_deductions_source" CHECK (
      "barber_deductions"."amount_pesewas" > 0 AND (
        ("barber_deductions"."attendance_id" IS NULL AND "barber_deductions"."recorded_by" IS NOT NULL
          AND "barber_deductions"."start_time" IS NULL AND "barber_deductions"."minutes_late" IS NULL AND "barber_deductions"."rate_pesewas" IS NULL)
        OR
        ("barber_deductions"."attendance_id" IS NOT NULL AND "barber_deductions"."recorded_by" IS NULL AND "barber_deductions"."start_time" IS NOT NULL
          AND "barber_deductions"."minutes_late" IS NOT NULL AND "barber_deductions"."minutes_late" > 0
          AND "barber_deductions"."rate_pesewas" IS NOT NULL AND "barber_deductions"."rate_pesewas" > 0
          AND "barber_deductions"."amount_pesewas" = "barber_deductions"."minutes_late" * "barber_deductions"."rate_pesewas")
      ));