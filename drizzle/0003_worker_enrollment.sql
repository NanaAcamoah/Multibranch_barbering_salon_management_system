CREATE TABLE "branch_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"started_by" uuid NOT NULL,
	"ended_by" uuid,
	CONSTRAINT "branch_memberships_valid_period" CHECK (("branch_memberships"."ended_at" IS NULL AND "branch_memberships"."ended_by" IS NULL) OR ("branch_memberships"."ended_at" IS NOT NULL AND "branch_memberships"."ended_by" IS NOT NULL AND "branch_memberships"."ended_at" > "branch_memberships"."started_at"))
);
--> statement-breakpoint
CREATE TABLE "worker_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"worker_number" integer GENERATED ALWAYS AS IDENTITY (sequence name "worker_profiles_worker_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"full_name" text NOT NULL,
	"phone_number" text NOT NULL,
	"enrolled_by" uuid NOT NULL,
	"enrolled_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "worker_profiles_worker_number_unique" UNIQUE("worker_number"),
	CONSTRAINT "worker_profiles_required_details" CHECK (btrim("worker_profiles"."full_name") <> '' AND btrim("worker_profiles"."phone_number") <> '')
);
--> statement-breakpoint
ALTER TABLE "branch_memberships" ADD CONSTRAINT "branch_memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_memberships" ADD CONSTRAINT "branch_memberships_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_memberships" ADD CONSTRAINT "branch_memberships_started_by_users_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_memberships" ADD CONSTRAINT "branch_memberships_ended_by_users_id_fk" FOREIGN KEY ("ended_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_profiles" ADD CONSTRAINT "worker_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worker_profiles" ADD CONSTRAINT "worker_profiles_enrolled_by_users_id_fk" FOREIGN KEY ("enrolled_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "branch_memberships_user_branch_idx" ON "branch_memberships" USING btree ("user_id","branch_id");--> statement-breakpoint
CREATE INDEX "branch_memberships_branch_idx" ON "branch_memberships" USING btree ("branch_id");--> statement-breakpoint
CREATE UNIQUE INDEX "branch_memberships_open_user_branch" ON "branch_memberships" USING btree ("user_id","branch_id") WHERE "branch_memberships"."ended_at" IS NULL;