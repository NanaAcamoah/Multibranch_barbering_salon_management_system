CREATE TABLE "compensation_agreements" (
	"version" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"commission_bps" integer,
	"commission_frequency" text NOT NULL,
	"salary_frequency" text NOT NULL,
	"weekly_payday" integer NOT NULL,
	"monthly_payday" integer NOT NULL,
	"recovery_bps" integer NOT NULL,
	"recorded_by" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"worker_id" uuid NOT NULL,
	"salary_pesewas" bigint,
	"effective_at" timestamp with time zone NOT NULL,
	"cancelled_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"reason" text,
	CONSTRAINT "compensation_valid_schedule" CHECK (commission_bps between 0 and 10000 and recovery_bps between 0 and 10000
  and weekly_payday between 1 and 7 and monthly_payday between 0 and 31
  and commission_frequency in ('DAILY','WEEKLY','MONTHLY') and salary_frequency in ('DAILY','WEEKLY','MONTHLY')),
	CONSTRAINT "compensation_valid_terms" CHECK (("compensation_agreements"."salary_pesewas" is not null or "compensation_agreements"."commission_bps" is not null)
   and ("compensation_agreements"."salary_pesewas" is null or "compensation_agreements"."salary_pesewas" between 1 and 9007199254740991)
   and ("compensation_agreements"."reason" is null or length(btrim("compensation_agreements"."reason")) between 1 and 500))
);
--> statement-breakpoint
CREATE TABLE "payroll_defaults" (
	"version" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"commission_bps" integer,
	"commission_frequency" text NOT NULL,
	"salary_frequency" text NOT NULL,
	"weekly_payday" integer NOT NULL,
	"monthly_payday" integer NOT NULL,
	"recovery_bps" integer NOT NULL,
	"recorded_by" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"singleton" boolean DEFAULT true NOT NULL,
	CONSTRAINT "payroll_defaults_singleton_unique" UNIQUE("singleton"),
	CONSTRAINT "payroll_defaults_valid" CHECK ("payroll_defaults"."singleton" and commission_bps between 0 and 10000 and recovery_bps between 0 and 10000
  and weekly_payday between 1 and 7 and monthly_payday between 0 and 31
  and commission_frequency in ('DAILY','WEEKLY','MONTHLY') and salary_frequency in ('DAILY','WEEKLY','MONTHLY'))
);
--> statement-breakpoint
CREATE TABLE "salary_shares" (
	"agreement_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"share_bps" integer NOT NULL,
	CONSTRAINT "salary_shares_agreement_id_branch_id_pk" PRIMARY KEY("agreement_id","branch_id"),
	CONSTRAINT "salary_share_valid" CHECK ("salary_shares"."share_bps" between 0 and 10000)
);
--> statement-breakpoint
ALTER TABLE "compensation_agreements" ADD CONSTRAINT "compensation_agreements_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compensation_agreements" ADD CONSTRAINT "compensation_agreements_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_defaults" ADD CONSTRAINT "payroll_defaults_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_shares" ADD CONSTRAINT "salary_shares_agreement_id_compensation_agreements_version_fk" FOREIGN KEY ("agreement_id") REFERENCES "public"."compensation_agreements"("version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_shares" ADD CONSTRAINT "salary_shares_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "compensation_worker_effective_idx" ON "compensation_agreements" USING btree ("worker_id","effective_at") WHERE "compensation_agreements"."cancelled_at" is null;