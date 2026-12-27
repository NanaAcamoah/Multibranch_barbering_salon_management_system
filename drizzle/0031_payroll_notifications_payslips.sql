CREATE TABLE "payroll_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recipient_id" uuid NOT NULL,
	"event" text NOT NULL,
	"message" text NOT NULL,
	"href" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "payroll_approvals" ADD COLUMN "identity" jsonb;--> statement-breakpoint
ALTER TABLE "payroll_notifications" ADD CONSTRAINT "payroll_notifications_recipient_id_users_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payroll_notification_event_idx" ON "payroll_notifications" USING btree ("recipient_id","event");--> statement-breakpoint
CREATE INDEX "payroll_notification_history_idx" ON "payroll_notifications" USING btree ("recipient_id","created_at");