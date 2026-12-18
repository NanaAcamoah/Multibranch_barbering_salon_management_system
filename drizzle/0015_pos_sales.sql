CREATE TYPE "public"."transaction_status" AS ENUM('APPROVED', 'VOIDED');--> statement-breakpoint
CREATE TABLE "haircut_transaction_items" (
	"transaction_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"service_name" text NOT NULL,
	"price_pesewas" integer NOT NULL,
	"quantity" integer NOT NULL,
	CONSTRAINT "haircut_transaction_items_transaction_id_service_id_pk" PRIMARY KEY("transaction_id","service_id"),
	CONSTRAINT "transaction_items_valid_details" CHECK (btrim("haircut_transaction_items"."service_name") <> '' AND "haircut_transaction_items"."price_pesewas" > 0 AND "haircut_transaction_items"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "haircut_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference_number" integer GENERATED ALWAYS AS IDENTITY (sequence name "haircut_transactions_reference_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"submission_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"operator_id" uuid NOT NULL,
	"barber_id" uuid NOT NULL,
	"service_time" timestamp with time zone NOT NULL,
	"total_pesewas" bigint NOT NULL,
	"status" "transaction_status" DEFAULT 'APPROVED' NOT NULL,
	"voided_at" timestamp with time zone,
	"voided_by" uuid,
	"void_reason" text,
	"replaces_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "haircut_transactions_reference_number_unique" UNIQUE("reference_number"),
	CONSTRAINT "haircut_transactions_submission_id_unique" UNIQUE("submission_id"),
	CONSTRAINT "haircut_transactions_replaces_id_unique" UNIQUE("replaces_id"),
	CONSTRAINT "transactions_valid_total" CHECK ("haircut_transactions"."total_pesewas" BETWEEN 1 AND 9007199254740991),
	CONSTRAINT "transactions_distinct_replacement" CHECK ("haircut_transactions"."id" <> "haircut_transactions"."replaces_id"),
	CONSTRAINT "transactions_void_details" CHECK (
      ("haircut_transactions"."status" = 'APPROVED' AND "haircut_transactions"."voided_at" IS NULL AND "haircut_transactions"."voided_by" IS NULL AND "haircut_transactions"."void_reason" IS NULL)
      OR ("haircut_transactions"."status" = 'VOIDED' AND "haircut_transactions"."voided_at" IS NOT NULL AND "haircut_transactions"."voided_by" IS NOT NULL AND nullif(btrim("haircut_transactions"."void_reason"), '') IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "haircut_transaction_items" ADD CONSTRAINT "haircut_transaction_items_transaction_id_haircut_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."haircut_transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "haircut_transaction_items" ADD CONSTRAINT "haircut_transaction_items_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "haircut_transactions" ADD CONSTRAINT "haircut_transactions_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "haircut_transactions" ADD CONSTRAINT "haircut_transactions_operator_id_users_id_fk" FOREIGN KEY ("operator_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "haircut_transactions" ADD CONSTRAINT "haircut_transactions_barber_id_barber_profiles_user_id_fk" FOREIGN KEY ("barber_id") REFERENCES "public"."barber_profiles"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "haircut_transactions" ADD CONSTRAINT "haircut_transactions_voided_by_users_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "haircut_transactions" ADD CONSTRAINT "haircut_transactions_replaces_id_haircut_transactions_id_fk" FOREIGN KEY ("replaces_id") REFERENCES "public"."haircut_transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transactions_branch_status_time_idx" ON "haircut_transactions" USING btree ("branch_id","status","service_time");--> statement-breakpoint
CREATE INDEX "transactions_barber_status_time_idx" ON "haircut_transactions" USING btree ("barber_id","status","service_time");