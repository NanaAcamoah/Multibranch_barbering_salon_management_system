ALTER TABLE "worker_profiles" DROP CONSTRAINT "worker_profiles_worker_number_unique";--> statement-breakpoint
ALTER TABLE "worker_profiles" ALTER COLUMN "worker_number" DROP IDENTITY;--> statement-breakpoint
CREATE UNIQUE INDEX "worker_profiles_staff_id_unique" ON "worker_profiles" USING btree ("worker_initials","worker_number");--> statement-breakpoint
-- Keep the old and new IDs paired for the Clerk username change.
DO $$
DECLARE
  profile record;
  suffix integer;
BEGIN
  FOR profile IN SELECT user_id, worker_initials, worker_number FROM worker_profiles LOOP
    SELECT n INTO suffix
    FROM generate_series(10, 99) AS n
    WHERE NOT EXISTS (
      SELECT 1 FROM worker_profiles
      WHERE worker_initials = profile.worker_initials AND worker_number = n
    ) AND NOT EXISTS (
      SELECT 1 FROM audit_logs WHERE action = 'STAFF_ID_RANDOMIZED'
      AND previous_values->>'workerInitials' = profile.worker_initials
      AND previous_values->>'workerNumber' = n::text
    )
    ORDER BY random() LIMIT 1;

    IF suffix IS NULL THEN
      RAISE EXCEPTION 'No free two-digit Staff ID for these initials';
    END IF;

    UPDATE worker_profiles SET worker_number = suffix WHERE user_id = profile.user_id;
    INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, previous_values, new_values)
    VALUES (
      (SELECT id FROM users WHERE role = 'SUPER_ADMIN'), 'STAFF_ID_RANDOMIZED', 'WORKER', profile.user_id,
      jsonb_build_object('workerInitials', profile.worker_initials, 'workerNumber', profile.worker_number),
      jsonb_build_object('workerInitials', profile.worker_initials, 'workerNumber', suffix)
    );
  END LOOP;
END $$;--> statement-breakpoint
ALTER TABLE "worker_profiles" ADD CONSTRAINT "worker_profiles_two_digit_number" CHECK ("worker_profiles"."worker_number" between 10 and 99);
