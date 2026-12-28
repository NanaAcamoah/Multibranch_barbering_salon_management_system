ALTER TABLE "compensation_agreements" ADD COLUMN "level" text;--> statement-breakpoint
ALTER TABLE "payroll_defaults" ADD COLUMN "entry_bps" integer DEFAULT 3000 NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_defaults" ADD COLUMN "middle_bps" integer DEFAULT 3300 NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_defaults" ADD COLUMN "manager_bps" integer DEFAULT 3500 NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_defaults" ADD COLUMN "probation_pesewas" bigint DEFAULT 200000 NOT NULL;--> statement-breakpoint
ALTER TABLE "compensation_agreements" ADD CONSTRAINT "compensation_level_terms" CHECK ("compensation_agreements"."level" is null or
      ("compensation_agreements"."level" = 'PROBATIONARY' and "compensation_agreements"."salary_pesewas" is not null and "compensation_agreements"."salary_frequency" = 'MONTHLY' and "compensation_agreements"."commission_bps" is null)
      or ("compensation_agreements"."level" in ('ENTRY','MIDDLE','BRANCH_MANAGER') and "compensation_agreements"."salary_pesewas" is null and "compensation_agreements"."commission_bps" is not null));--> statement-breakpoint
ALTER TABLE "payroll_defaults" ADD CONSTRAINT "payroll_level_rates" CHECK ("payroll_defaults"."entry_bps" between 0 and 10000 and "payroll_defaults"."middle_bps" between 0 and 10000
      and "payroll_defaults"."manager_bps" between 0 and 10000 and "payroll_defaults"."probation_pesewas" between 1 and 9007199254740991);