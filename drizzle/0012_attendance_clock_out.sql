ALTER TABLE "attendance" ADD COLUMN "departed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "attendance" ADD COLUMN "departure_request_id" uuid;--> statement-breakpoint
ALTER TABLE "attendance" ADD COLUMN "requested_departure_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "attendance" ADD COLUMN "departure_reason" text;--> statement-breakpoint
ALTER TABLE "attendance" ADD COLUMN "departure_reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "attendance" ADD COLUMN "departure_reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_departure_reviewed_by_users_id_fk" FOREIGN KEY ("departure_reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_departure_times" CHECK (("attendance"."departed_at" IS NULL OR "attendance"."departed_at" >= "attendance"."arrived_at")
        AND ("attendance"."requested_departure_at" IS NULL OR "attendance"."requested_departure_at" >= "attendance"."arrived_at")
        AND (("attendance"."departed_at" IS NULL AND "attendance"."requested_departure_at" IS NULL)
          OR "attendance"."status" IN ('CLOCKED_IN', 'APPROVED')));