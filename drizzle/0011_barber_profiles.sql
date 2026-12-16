CREATE TABLE "barber_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"employment_start_date" date
);
--> statement-breakpoint
ALTER TABLE "barber_profiles" ADD CONSTRAINT "barber_profiles_user_id_worker_profiles_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."worker_profiles"("user_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
INSERT INTO "barber_profiles" ("user_id")
SELECT w."user_id" FROM "worker_profiles" w
INNER JOIN "users" u ON u."id" = w."user_id"
WHERE u."role" = 'BARBER';
