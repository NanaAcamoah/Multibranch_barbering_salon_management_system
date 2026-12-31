ALTER TABLE "compensation_agreements" DROP CONSTRAINT "compensation_level_terms";--> statement-breakpoint
ALTER TABLE "compensation_agreements" ADD COLUMN "locum_leave_pesewas" integer;--> statement-breakpoint
ALTER TABLE "compensation_agreements" ADD CONSTRAINT "compensation_level_terms" CHECK (case when "compensation_agreements"."level" = 'LOCUM' then
        "compensation_agreements"."salary_frequency" = 'MONTHLY' and "compensation_agreements"."commission_frequency" = 'MONTHLY' and "compensation_agreements"."monthly_payday" = 0
        and (("compensation_agreements"."salary_pesewas" is not null and "compensation_agreements"."commission_bps" is null and "compensation_agreements"."locum_leave_pesewas" is null)
          or ("compensation_agreements"."salary_pesewas" is null and "compensation_agreements"."commission_bps" is not null and "compensation_agreements"."locum_leave_pesewas" is not null and "compensation_agreements"."locum_leave_pesewas" > 0))
      else "compensation_agreements"."locum_leave_pesewas" is null and ("compensation_agreements"."level" is null or
      ("compensation_agreements"."level" = 'PROBATIONARY' and "compensation_agreements"."salary_pesewas" is not null and "compensation_agreements"."salary_frequency" = 'MONTHLY' and "compensation_agreements"."commission_bps" is null)
      or ("compensation_agreements"."level" in ('ENTRY','MIDDLE','BRANCH_MANAGER') and "compensation_agreements"."salary_pesewas" is null and "compensation_agreements"."commission_bps" is not null)) end);