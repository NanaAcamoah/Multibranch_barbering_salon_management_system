CREATE TYPE "public"."account_status" AS ENUM('PENDING', 'ACTIVE', 'REJECTED', 'SUSPENDED', 'INACTIVE');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('SUPER_ADMIN', 'MANAGER', 'BARBER', 'CASHIER');--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clerk_user_id" text,
	"role" "user_role",
	"status" "account_status" DEFAULT 'PENDING' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_clerk_user_id_unique" UNIQUE("clerk_user_id"),
	CONSTRAINT "users_active_account_requires_role" CHECK ("users"."status" <> 'ACTIVE' OR "users"."role" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "users_single_super_admin" ON "users" USING btree ("role") WHERE "users"."role" = 'SUPER_ADMIN';