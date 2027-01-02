# EddGima Barbering Salon Management

A multi-branch barbering management app built with Next.js, Clerk, Neon Postgres, and Drizzle.

## Local setup

Use the Bun version listed in `package.json` and a compatible Node.js release with built-in WebSocket support, such as Node.js 24.

1. Install dependencies with `bun install --frozen-lockfile`.
2. If this is a fresh checkout, copy [.env.example](.env.example) to `.env`. Fill it with keys from your Clerk development instance and both connection strings from the same Neon development branch.
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` are your Clerk development keys.
   - `DATABASE_URL` is the pooled connection string for the app.
   - `DATABASE_URL_UNPOOLED` is the direct connection string for Drizzle migrations.
   - `STAFF_BANK_ENCRYPTION_KEY` protects staff bank details. For a new database, generate 32 random bytes encoded as Base64 and store the value as a server secret. All deployments using the same database need the same key. Back it up securely. Replacing it without re-encrypting records makes existing bank details unreadable.
   - `UPLOADTHING_TOKEN` is required to enroll workers with profile pictures. See the [UploadThing setup notes](docs/context/library-docs.md#uploadthing).
3. Run `bun run env:encrypt`. Keep `.env` and `.env.keys` local. To edit an existing encrypted `.env`, run `bun run env:decrypt`, make the changes, then re-encrypt it.
4. Run `bun run db:migrate` to apply the checked-in migrations to your development database.
5. Run `bun run dev` and open `http://localhost:3000`. The staff portal offers email signup, email sign-in and Worker ID sign-in.

## Checks

```sh
bun run lint
bun run format:check
bun run typecheck
bun run verify
bun run build
```

When you change the database schema, run `bun run db:generate --name=<change>` and review the generated SQL before applying it.

### Database checks

Pull requests run the checks above without database credentials. The verification scripts exercise account restrictions, live updates, report controls and payroll calculations. No development server is needed.

Run the integration suite only with the direct `DATABASE_URL_UNPOOLED` of a migrated, isolated Neon development database. Never use production credentials. With the encrypted development environment in place, use PowerShell from the repository root.

```powershell
$env:NODE_ENV = "development"
bun --no-env-file run dotenvx run --strict -f .env -- bun --no-env-file run verify:database
```

Attendance and POS checks use temporary tables. The audit and payroll concurrency checks need permission to create schemas. They copy table definitions into unique test schemas, use synthetic records and remove their own schemas in cleanup. If a run is interrupted, check the test database for that run’s `audit_test_` or `payroll_test_` schema before retrying. Clerk and live delivery are simulated.

To run the same database checks on GitHub, configure the Actions secret `TEST_DATABASE_URL_UNPOOLED` for an isolated test database and manually run **PR Checks** from `development` or `main`. Only the integration step receives it.

## Initialize the development Super Admin

Sign up with the owner's intended development account and verify its primary email address. In the Clerk development dashboard, copy that user's ID from **Users**. Confirm your local environment points to the intended Neon development branch, then run:

```sh
bun run auth:bootstrap-owner user_REPLACE_WITH_OWNER_ID
```

The command creates or activates the single Super Admin in development. You can rerun it for the same active owner. Sign in as the owner to open the dashboard automatically. Other email accounts stay pending and see instructions to contact the Super Admin for a Worker ID and activation code.

See the [architecture](docs/context/architecture.md), [library setup notes](docs/context/library-docs.md), and [progress tracker](docs/context/progress-tracker.md) for project details.
