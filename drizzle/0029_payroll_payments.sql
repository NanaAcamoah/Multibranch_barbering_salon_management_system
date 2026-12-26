CREATE TABLE "payment_allocations" (
	"payment_id" uuid NOT NULL,
	"approval_id" uuid NOT NULL,
	"amount_pesewas" bigint NOT NULL,
	CONSTRAINT "payment_allocations_payment_id_approval_id_pk" PRIMARY KEY("payment_id","approval_id"),
	CONSTRAINT "payment_allocation_positive" CHECK ("payment_allocations"."amount_pesewas">0)
);
--> statement-breakpoint
CREATE TABLE "payment_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"reason" text,
	"actor_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_event_valid" CHECK ("payment_events"."kind" in ('RECEIVED','DISPUTED','CONFIRMED','VOIDED','REPLACED') and ("payment_events"."kind"='RECEIVED' or length(btrim(coalesce("payment_events"."reason",''))) between 1 and 500))
);
--> statement-breakpoint
CREATE TABLE "payroll_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"worker_id" uuid NOT NULL,
	"submission_id" uuid NOT NULL,
	"request_version" text NOT NULL,
	"amount_pesewas" bigint NOT NULL,
	"method" text NOT NULL,
	"payment_date" date NOT NULL,
	"reference" text,
	"notes" text,
	"replaces_id" uuid,
	"recorded_by" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_valid" CHECK ("payroll_payments"."amount_pesewas" > 0 and "payroll_payments"."method" in ('CASH','MOBILE_MONEY','BANK_TRANSFER') and length(coalesce("payroll_payments"."reference",'')) <= 150 and length(coalesce("payroll_payments"."notes",'')) <= 500)
);
--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_payment_id_payroll_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payroll_payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_approval_id_payroll_approvals_id_fk" FOREIGN KEY ("approval_id") REFERENCES "public"."payroll_approvals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_payment_id_payroll_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payroll_payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_payments" ADD CONSTRAINT "payroll_payments_worker_id_worker_profiles_user_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_payments" ADD CONSTRAINT "payroll_payments_replaces_id_payroll_payments_id_fk" FOREIGN KEY ("replaces_id") REFERENCES "public"."payroll_payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_payments" ADD CONSTRAINT "payroll_payments_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_event_kind_idx" ON "payment_events" USING btree ("payment_id","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_response_idx" ON "payment_events" USING btree ("payment_id") WHERE "payment_events"."kind" in ('RECEIVED','DISPUTED');--> statement-breakpoint
CREATE UNIQUE INDEX "payment_reversal_idx" ON "payment_events" USING btree ("payment_id") WHERE "payment_events"."kind" in ('VOIDED','REPLACED');--> statement-breakpoint
CREATE UNIQUE INDEX "payment_submission_worker_idx" ON "payroll_payments" USING btree ("submission_id","worker_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_replacement_idx" ON "payroll_payments" USING btree ("replaces_id");