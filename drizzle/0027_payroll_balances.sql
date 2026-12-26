CREATE TABLE "payroll_opening_balances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"worker_id" uuid NOT NULL,
	"agreement_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"through" date NOT NULL,
	"amount_pesewas" bigint NOT NULL,
	"reason" text NOT NULL,
	"recorded_by" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payroll_opening_valid" CHECK ("payroll_opening_balances"."kind" in ('SALARY','COMMISSION','PRIOR','OVERPAYMENT','ADVANCE')
      and "payroll_opening_balances"."amount_pesewas" between 1 and 9007199254740991 and length(btrim("payroll_opening_balances"."reason")) between 1 and 500)
);
--> statement-breakpoint
CREATE TABLE "payroll_recoveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"worker_id" uuid NOT NULL,
	"period" text NOT NULL,
	"payday" date NOT NULL,
	"source_id" uuid NOT NULL,
	"deduction_id" uuid,
	"opening_id" uuid,
	"amount_pesewas" bigint NOT NULL,
	"recorded_by" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payroll_recovery_valid" CHECK ("payroll_recoveries"."amount_pesewas" <> 0 and length(btrim("payroll_recoveries"."period")) > 0
      and (("payroll_recoveries"."deduction_id" is not null and "payroll_recoveries"."opening_id" is null)
        or ("payroll_recoveries"."deduction_id" is null and "payroll_recoveries"."opening_id" is not null and "payroll_recoveries"."source_id" = "payroll_recoveries"."opening_id")))
);
--> statement-breakpoint
ALTER TABLE "payroll_opening_balances" ADD CONSTRAINT "payroll_opening_balances_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_opening_balances" ADD CONSTRAINT "payroll_opening_balances_agreement_id_compensation_agreements_version_fk" FOREIGN KEY ("agreement_id") REFERENCES "public"."compensation_agreements"("version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_opening_balances" ADD CONSTRAINT "payroll_opening_balances_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_recoveries" ADD CONSTRAINT "payroll_recoveries_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_recoveries" ADD CONSTRAINT "payroll_recoveries_deduction_id_barber_deductions_id_fk" FOREIGN KEY ("deduction_id") REFERENCES "public"."barber_deductions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_recoveries" ADD CONSTRAINT "payroll_recoveries_opening_id_payroll_opening_balances_id_fk" FOREIGN KEY ("opening_id") REFERENCES "public"."payroll_opening_balances"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_recoveries" ADD CONSTRAINT "payroll_recoveries_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payroll_opening_worker_kind_idx" ON "payroll_opening_balances" USING btree ("worker_id","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "payroll_recovery_period_source_idx" ON "payroll_recoveries" USING btree ("worker_id","period","source_id");