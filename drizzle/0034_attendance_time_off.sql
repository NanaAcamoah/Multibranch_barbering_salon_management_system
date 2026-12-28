CREATE TABLE "time_off_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"worker_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"reason" text NOT NULL,
	"status" text NOT NULL,
	"requested_by" uuid NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"entry_leave_pesewas" integer DEFAULT 8000 NOT NULL,
	"middle_leave_pesewas" integer DEFAULT 10000 NOT NULL,
	"manager_leave_pesewas" integer DEFAULT 12000 NOT NULL,
	CONSTRAINT "time_off_valid" CHECK ("time_off_requests"."start_date" <= "time_off_requests"."end_date" and "time_off_requests"."kind" in ('LEAVE','OFF')
    and length(btrim("time_off_requests"."reason")) between 1 and 500 and entry_leave_pesewas > 0 and middle_leave_pesewas > 0 and manager_leave_pesewas > 0
    and (("time_off_requests"."status" = 'PENDING' and "time_off_requests"."reviewed_by" is null and "time_off_requests"."reviewed_at" is null)
      or ("time_off_requests"."status" in ('APPROVED','REJECTED') and "time_off_requests"."reviewed_by" is not null and "time_off_requests"."reviewed_at" is not null)))
);
--> statement-breakpoint
ALTER TABLE "payroll_defaults" ADD COLUMN "entry_leave_pesewas" integer DEFAULT 8000 NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_defaults" ADD COLUMN "middle_leave_pesewas" integer DEFAULT 10000 NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_defaults" ADD COLUMN "manager_leave_pesewas" integer DEFAULT 12000 NOT NULL;--> statement-breakpoint
ALTER TABLE "time_off_requests" ADD CONSTRAINT "time_off_requests_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_off_requests" ADD CONSTRAINT "time_off_requests_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_off_requests" ADD CONSTRAINT "time_off_requests_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "time_off_worker_dates_idx" ON "time_off_requests" USING btree ("worker_id","status","start_date","end_date");--> statement-breakpoint
ALTER TABLE "payroll_defaults" ADD CONSTRAINT "payroll_leave_rates" CHECK (entry_leave_pesewas > 0 and middle_leave_pesewas > 0 and manager_leave_pesewas > 0);