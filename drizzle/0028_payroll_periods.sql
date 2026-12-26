CREATE TABLE "payroll_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"worker_id" uuid NOT NULL,
	"payday" date NOT NULL,
	"revision" integer NOT NULL,
	"early" boolean NOT NULL,
	"gross_pesewas" bigint NOT NULL,
	"recovered_pesewas" bigint NOT NULL,
	"statement" jsonb NOT NULL,
	"approved_by" uuid NOT NULL,
	"approved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payroll_approval_valid" CHECK ("payroll_approvals"."revision" > 0 and "payroll_approvals"."recovered_pesewas" between 0 and "payroll_approvals"."gross_pesewas")
);
--> statement-breakpoint
CREATE TABLE "payroll_periods" (
	"worker_id" uuid NOT NULL,
	"period" text NOT NULL,
	"start_date" date NOT NULL,
	"last_date" date NOT NULL,
	"payday" date NOT NULL,
	"closed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payroll_periods_worker_id_period_pk" PRIMARY KEY("worker_id","period"),
	CONSTRAINT "payroll_period_dates" CHECK ("payroll_periods"."start_date" <= "payroll_periods"."last_date" and "payroll_periods"."last_date" <= "payroll_periods"."payday")
);
--> statement-breakpoint
ALTER TABLE "payroll_approvals" ADD CONSTRAINT "payroll_approvals_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_approvals" ADD CONSTRAINT "payroll_approvals_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_periods" ADD CONSTRAINT "payroll_periods_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payroll_approval_revision_idx" ON "payroll_approvals" USING btree ("worker_id","payday","revision");