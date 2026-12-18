CREATE TABLE "service_branch_settings" (
	"service_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"available" boolean DEFAULT true NOT NULL,
	"price_pesewas" integer,
	CONSTRAINT "service_branch_settings_service_id_branch_id_pk" PRIMARY KEY("service_id","branch_id"),
	CONSTRAINT "service_branch_settings_positive_price" CHECK ("service_branch_settings"."price_pesewas" > 0)
);
--> statement-breakpoint
CREATE TABLE "service_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_categories_name_required" CHECK (btrim("service_categories"."name") <> '')
);
--> statement-breakpoint
CREATE TABLE "services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"picture_key" text,
	"price_pesewas" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "services_name_required" CHECK (btrim("services"."name") <> ''),
	CONSTRAINT "services_positive_price" CHECK ("services"."price_pesewas" > 0)
);
--> statement-breakpoint
ALTER TABLE "service_branch_settings" ADD CONSTRAINT "service_branch_settings_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_branch_settings" ADD CONSTRAINT "service_branch_settings_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_category_id_service_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."service_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "services_category_idx" ON "services" USING btree ("category_id");