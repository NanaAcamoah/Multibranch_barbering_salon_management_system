ALTER TABLE "barber_deductions" DROP CONSTRAINT "barber_deductions_barber_id_barber_profiles_user_id_fk";
--> statement-breakpoint
ALTER TABLE "barber_deductions" ADD CONSTRAINT "barber_deductions_barber_id_worker_profiles_user_id_fk" FOREIGN KEY ("barber_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE no action ON UPDATE no action;