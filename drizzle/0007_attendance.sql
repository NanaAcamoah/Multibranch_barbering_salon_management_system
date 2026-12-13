CREATE TYPE "public"."attendance_status" AS ENUM('CLOCKED_IN', 'PENDING', 'APPROVED', 'REJECTED');--> statement-breakpoint
CREATE TABLE "attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"day" date NOT NULL,
	"arrived_at" timestamp with time zone NOT NULL,
	"status" "attendance_status" NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_at" timestamp with time zone,
	"reviewed_by" uuid
);
--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "attendance_latitude" double precision;--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "attendance_longitude" double precision;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_open_day_unique" ON "attendance" USING btree ("user_id","day") WHERE "attendance"."status" <> 'REJECTED';--> statement-breakpoint
CREATE INDEX "attendance_day_branch_idx" ON "attendance" USING btree ("day","branch_id");--> statement-breakpoint
CREATE INDEX "attendance_worker_day_idx" ON "attendance" USING btree ("user_id","day");--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_attendance_coordinates" CHECK ((("branches"."attendance_latitude" IS NULL AND "branches"."attendance_longitude" IS NULL) OR ("branches"."attendance_latitude" BETWEEN -90 AND 90 AND "branches"."attendance_longitude" BETWEEN -180 AND 180)) IS TRUE);