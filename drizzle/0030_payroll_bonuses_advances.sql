CREATE TABLE "payroll_advances" (
	"id" uuid PRIMARY KEY NOT NULL,
	"worker_id" uuid NOT NULL,
	"entry_date" date NOT NULL,
	"amount_pesewas" bigint NOT NULL,
	"recorded_by" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"repayment_start" date NOT NULL,
	"frequency" text NOT NULL,
	"plan" text NOT NULL,
	"instalments" integer,
	"custom_pesewas" bigint,
	CONSTRAINT "payroll_advance_valid" CHECK ("payroll_advances"."amount_pesewas" between 1 and 9007199254740991 and "payroll_advances"."repayment_start" >= "payroll_advances"."entry_date"
    and "payroll_advances"."frequency" in ('DAILY','WEEKLY','MONTHLY') and (
      ("payroll_advances"."plan"='FULL' and "payroll_advances"."instalments" is null and "payroll_advances"."custom_pesewas" is null)
      or ("payroll_advances"."plan"='EQUAL' and "payroll_advances"."custom_pesewas" is null and "payroll_advances"."instalments" is not null and "payroll_advances"."instalments" between 2 and "payroll_advances"."amount_pesewas")
      or ("payroll_advances"."plan"='CUSTOM' and "payroll_advances"."instalments" is null and "payroll_advances"."custom_pesewas" is not null and "payroll_advances"."custom_pesewas" between 1 and "payroll_advances"."amount_pesewas")))
);
--> statement-breakpoint
CREATE TABLE "payroll_bonuses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"worker_id" uuid NOT NULL,
	"entry_date" date NOT NULL,
	"amount_pesewas" bigint NOT NULL,
	"recorded_by" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reason" text NOT NULL,
	CONSTRAINT "payroll_bonus_valid" CHECK ("payroll_bonuses"."amount_pesewas" between 1 and 9007199254740991 and length(btrim("payroll_bonuses"."reason")) between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "payroll_recoveries" DROP CONSTRAINT "payroll_recovery_valid";--> statement-breakpoint
ALTER TABLE "payroll_recoveries" ADD COLUMN "advance_id" uuid;--> statement-breakpoint
ALTER TABLE "payroll_advances" ADD CONSTRAINT "payroll_advances_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_advances" ADD CONSTRAINT "payroll_advances_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_bonuses" ADD CONSTRAINT "payroll_bonuses_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_bonuses" ADD CONSTRAINT "payroll_bonuses_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payroll_advance_worker_date_idx" ON "payroll_advances" USING btree ("worker_id","entry_date");--> statement-breakpoint
CREATE INDEX "payroll_bonus_worker_date_idx" ON "payroll_bonuses" USING btree ("worker_id","entry_date");--> statement-breakpoint
ALTER TABLE "payroll_recoveries" ADD CONSTRAINT "payroll_recoveries_advance_id_payroll_advances_id_fk" FOREIGN KEY ("advance_id") REFERENCES "public"."payroll_advances"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_recoveries" ADD CONSTRAINT "payroll_recovery_valid" CHECK ("payroll_recoveries"."amount_pesewas" <> 0 and length(btrim("payroll_recoveries"."period")) > 0
      and num_nonnulls("payroll_recoveries"."deduction_id","payroll_recoveries"."opening_id","payroll_recoveries"."advance_id") = 1
      and ("payroll_recoveries"."deduction_id" is not null or "payroll_recoveries"."source_id" = coalesce("payroll_recoveries"."opening_id","payroll_recoveries"."advance_id")));