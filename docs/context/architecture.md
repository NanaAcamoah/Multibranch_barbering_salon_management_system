# Architecture — Multi-Branch Barbering Management System

Technical design proposal supporting [project-overview.md](project-overview.md). Confirmed business rules remain in the overview; proposed implementation decisions are identified here.

## 1. Technology stack

| Technology                            | Purpose                                                                  | Status      |
| ------------------------------------- | ------------------------------------------------------------------------ | ----------- |
| Next.js App Router                    | Full-stack framework                                                     | Confirmed   |
| Clerk                                 | Authentication and sessions                                              | Confirmed   |
| Neon PostgreSQL                       | Relational database                                                      | Confirmed   |
| Drizzle ORM                           | Schemas, queries and migrations                                          | Confirmed   |
| TypeScript, React                     | Application development                                                  | Recommended |
| Tailwind CSS, shadcn/ui, Lucide React | Responsive interface                                                     | Recommended |
| Zod, React Hook Form                  | Validation and forms                                                     | Recommended |
| Recharts                              | Analytics visualization                                                  | Recommended |
| Bun                                   | Package manager and script runner (proposed based on earlier preference) | Proposed    |
| Git, GitHub                           | Version control and repository                                           | Required    |
| Vercel                                | Hosting                                                                  | Recommended |
| Vitest, Playwright                    | Automated testing                                                        | Recommended |
| ESLint, Prettier                      | Code quality                                                             | Recommended |

## 2. Architecture

Use a modular Next.js application. Clerk manages identity and sessions; Neon is the source of truth for application roles, account status, branch assignments and business records. Drizzle manages database access and migrations. Server-side services enforce authorization, validation and business rules before accessing the database.

```mermaid
flowchart TD
    U[Owner, managers, barbers and cashiers] --> N[Next.js application]
    N --> C[Clerk authentication]
    N --> A[Server-side authorization]
    C --> A
    A --> B[Business services]
    B --> D[Drizzle ORM]
    D --> P[Neon PostgreSQL]
```

The system is single-business, not a multi-tenant SaaS application. Branch selection is a UI context, not an authorization mechanism.

## 3. Proposed database model

| Table                  | Purpose                                                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users`                | Clerk identity, application role and account status                                                                                               |
| `worker_profiles`      | Worker ID number, full name, phone number, UploadThing file key and enrollment details linked one-to-one to a local user                          |
| `branches`             | Branch details and operational status                                                                                                             |
| `branch_memberships`   | Effective-dated worker assignments per branch, including overlapping assignments to different branches for rotating barbers                       |
| `barber_profiles`      | Barber-specific profile linked to user                                                                                                            |
| `haircut_transactions` | Service records with barber, branch where the service took place, service time and approval state                                                 |
| `expense_categories`   | Expense classification                                                                                                                            |
| `expenses`             | Branch expenses and correction/void status                                                                                                        |
| `barber_deductions`    | Proposed records linked to barber profiles with exact amounts, required reasons, effective dates, recording administrators and correction history |
| `audit_logs`           | Administrative and financial activity history                                                                                                     |
| `system_settings`      | Business reporting configuration                                                                                                                  |

Use primary and foreign keys, unique Clerk user IDs and branch codes, and positive monetary constraints. Keep one barber profile per barber user and a membership record for each user, branch and assignment period. Index memberships for lookups by user and branch, and index branch, barber, service date, status and expense date for reporting. Store money as integer minor units (pesewas) or exact PostgreSQL numeric values, never floating-point values. Store timestamps consistently and apply the business timezone for reports. Use database transactions for multi-step changes.

## 4. Proposed application routes

```text
/
/sign-in
/worker-sign-in
/pending-approval
/dashboard
/branches
/branches/new
/branches/[branchId]
/workers
/workers/new
/workers/[workerId]
/workers/[workerId]/edit
/barbers
/barbers/[barberId]
/haircuts
/haircuts/new
/haircuts/approvals
/haircuts/[transactionId]
/expenses
/expenses/new
/expenses/categories
/reports/daily
/reports/weekly
/reports/monthly
/reports/revenue
/reports/expenses
/reports/profit-loss
/audit-logs
/profile
/settings
```

Protect management routes and their underlying server operations. Route names are proposed and may evolve during implementation.

## 5. Project structure

Proposed feature-oriented layout using the Next.js App Router:

```text
src/
  app/
    (auth)/
    (onboarding)/
    (dashboard)/
    api/webhooks/clerk/route.ts
  components/
    ui/
    layout/
  features/
    branches/
    workers/
    barbers/
    haircuts/
    expenses/
    reports/
  server/
    auth/
    services/
    repositories/
  db/
    schema/
    index.ts
  lib/
  types/
drizzle/
tests/
  unit/
  integration/
  e2e/
public/
drizzle.config.ts
.env.example
project-overview.md
architecture.md
```

Keep database and authorization modules server-only. Feature modules own their validation schemas and presentation components. Server Components read data through authorized services; Server Actions handle form mutations; Route Handlers support webhooks and external interfaces. Avoid unnecessary internal HTTP calls.

## 6. Authentication and authorization

Clerk authenticates identities and supports email signup from the staff portal. Neon determines application access. Map the authenticated Clerk ID to a unique local user. Email signup creates a pending account without a role. The application directs pending accounts to contact the Super Admin. Initialize the owner using a controlled process and a verified Clerk ID. The database enforces a single Super Admin.

Every protected read and mutation must verify active account status, role, action permission and branch scope. Centralize checks in server-only helpers such as `requireActiveUser`, `requirePermission` and `requireBranchAccess`. Derive barber identity from the session for self-recorded haircuts. Managers and barbers can select from their assigned active branches. Cashiers use their single current branch. Validate the requested branch on each operation, including when a previously selected assignment has ended.

For branch-scoped staff, authorize historical reads and reviews against the transaction's original branch and the staff member's current permissions for that branch. A barber's personal history is scoped by their own barber ID and can include services from former assignments or inactive branches. Branch filters on personal history further restrict that result.

Authorize deduction reads for the Super Admin and for barbers viewing their own records. For barber reads, derive the barber profile ID from the authenticated session and enforce ownership on the server.

## 7. Database integrity and workflows

The dashboard stores a per-account branch preference in a session cookie. Each server request resolves it against current permissions. Managers and barbers use active assignments. Only the Super Admin has an all-branches view. Live clock-in independently matches the closest active shop pin within 5 metres. A visit does not create an assignment. Missed check-ins require an assignment at the requested time.

Migration 0012 adds departure and missed clock-out review fields to the attendance record. Live clock-out checks the worker’s original active branch on the same Ghana business day. The server discards device coordinates after the distance check. Departure submissions and reviews lock the arrival row and write the audit event in the same transaction. Each resubmission gets a new request ID so an earlier review cannot approve a replacement request.

Migration 0011 adds one barber profile per barber keyed by the worker ID in the database. The Super Admin can enter an optional employment start date. Name, phone, picture, account status and assignments come from existing records. Changing roles retains the profile and hides it from the barber directory until the worker becomes a barber again.

Use Drizzle migrations and review generated SQL before applying it. The proposed table names in section 3 are canonical for this design. Add `transaction_reviews` for append-only review history, including reviewer, decision, reason and timestamp. Use `SUPER_ADMIN`, `MANAGER`, `BARBER`, `CASHIER` consistently as role values. Use database enums or check constraints for statuses. Preserve original branch IDs on transactions.

Store membership start and end as timezone-aware timestamps. Treat a period as inclusive of its start and exclusive of its end. A missing end represents an open-ended assignment. Require the end to be after the start when present. Allow a barber or manager to hold overlapping memberships at different branches. Prevent overlapping periods for the same user and branch, and across branches for cashiers. Serialize membership changes for the same worker by locking the worker row in the transaction before checking period overlaps and writing changes.

Use a Neon-compatible driver supporting interactive transactions for multi-step writes (for example, the Neon serverless Pool with Drizzle). Do not assume independent HTTP queries are atomic.

- Direct enrollment — Require an active Super Admin. Create the local user, numbered worker profile, initial branch memberships and audit record in one transaction. Managers and barbers can start at multiple active branches. A cashier starts at one branch. Keep the worker pending until they redeem an expiring, single-use activation code issued by the Super Admin and set a Clerk password. The worker signs in with their worker ID. Password recovery uses a new code issued after the Super Admin verifies the worker's identity.
- Worker IDs — PostgreSQL assigns a unique number from 1 to 9999. Enrollment stores the initials once, taking the first letter of each space-separated or hyphenated name. The app shows `EHS-IT-01`, padding single-digit numbers with a zero and keeping all digits above 99. Renaming or deleting a worker leaves the sequence in place. Sign-in uses the lowercase EHS ID as the Clerk username. Activation and password reset check both initials and number. Before applying migration 0010 in an environment with existing workers, update each linked Clerk username to match the EHS ID from migration 0009 and verify the account links.
- Assignment changes — Add or end the specified branch membership and audit the change in the same transaction. Keep memberships for other branches and retain prior periods. Pending haircuts remain in their original branch.
- Worker profile pictures — The enrollment action authorizes the Super Admin and validates the file before uploading it to UploadThing with public-read access. Neon stores the key with the worker profile. The worker detail page still requires authorization, and anyone with the direct UploadThing photo link can view the image.
- Worker administration — The Super Admin can edit a worker's name, phone, role, avatar and branch assignments. Deleting from the directory removes the local account, worker profile and all branch memberships in one transaction and records a deletion event in the audit log. Existing foreign key references from other records block deletion.
- Haircut creation — Verify current recording permission for the active service branch, including the barber's current membership for self-recorded entries. Verify that the barber's membership for that same branch covers the service time. A manager, cashier or owner with recording permission may enter a service after the barber's assignment ends if it was performed during that assignment. Store the validated service branch on the transaction. Serialize the barber's membership validation and haircut insert against assignment changes using the same worker row lock. Validate the amount and service timestamp, and use a unique idempotency key to prevent repeated submissions.
- Review: conditionally update only a pending transaction within the reviewer's branch scope; append review and audit records in the same transaction. Concurrent reviews must not both succeed.
- Correction: pending entries may be corrected by their creator; rejected entries may be resubmitted with history. Approved entries are voided and replaced under the proposed policy. Link replacements to original records.
- Expenses: validate category, branch and amount; audit corrections and voids.
- Barber deductions: require an active Super Admin, a valid barber profile, a positive exact amount and a nonblank reason. Record the effective date and actor. Preserve the original record on correction or void and append the audit event in the same transaction.

Prefer integer pesewas with safe integer or bigint handling for money. Validate amounts to two decimal places at input and avoid floating-point arithmetic. Use timezone-aware timestamps for service events and date fields for expenses where appropriate. Add composite indexes for branch/status/service time and barber/status/service time, and branch/expense date. Verify query plans as data grows.

## 8. Reporting architecture

Use deduction records for the authorized deduction view. Exclude them from haircut counts, gross revenue, operational expenses and profit/loss calculations for branch and consolidated reports.

Calculate totals using SQL COUNT and SUM over approved haircut transactions and valid expenses. Apply the viewer's authorized scope before aggregation. Group branch totals by the recorded service branch and barber totals by barber ID across the authorized service records. Aggregate directly from the transaction rows so overlapping and ended memberships have no effect on counts or revenue. Use service time rather than approval time; late approvals and voids update the original period. Use half-open date ranges in the configured business timezone. Proposed defaults are GHS, Africa/Accra and Monday-start weeks. Compute revenue and expense aggregates separately before combining to avoid join multiplication. Return zero for empty totals and null for undefined margins. Initially query source records directly; no scheduled aggregation jobs or summary tables are necessary. Introduce caching only when measured performance requires it, with authorization-aware keys and invalidation after mutations.

## 9. Security and operational controls

Validate all inputs on the server using the proposed Zod library. Use parameterized Drizzle queries, least-privilege database credentials, secure transport, verified Clerk webhook signatures and replay-safe processing. Do not expose secrets in client bundles or logs. Audit administrative and financial mutations in the same transaction as the change. Restrict audit access and avoid logging credentials or unnecessary personal data. Rate-limit sensitive public endpoints as appropriate. Provide accessible error, loading and empty states without leaking internal details.

## 10. Environment and deployment

Use Bun as the package manager and commit its lockfile. Maintain separate development and production Clerk instances and Neon databases or branches. Use the [environment template](../../.env.example) and [local setup instructions](../../README.md#local-setup).

Vercel is the proposed host. Configure environment variables in the hosting platform, run reviewed migrations as a controlled release step, and smoke-test authentication, branch access and financial workflows. Configure database recovery according to the selected Neon plan and test restoration. Optional receipt uploads require a separate private object-storage solution; do not store large files directly in PostgreSQL by default.

## 11. Testing strategy

Cover Super Admin authorization for worker enrollment, verified identity before access and multiple initial barber assignments. For deductions, cover owner-only recording, invalid amounts and missing reasons, audit history, a barber viewing their own deductions and denial of access to another barber's deductions. Verify that deduction records leave haircut counts, gross revenue, expense totals and profit/loss totals unchanged in branch and consolidated reports.

Use proposed Vitest and Playwright tooling. Unit-test permission policies, monetary calculations and assignment period boundaries. Integration-test overlapping cross-branch barber assignments, rejection of same-branch overlaps, concurrent membership changes, enrollment, service-time eligibility, concurrent reviews, idempotency and audit atomicity. End-to-end test each role, pending/suspended access, direct unauthorized URLs and mutations, and a barber rotating between two branches. Verify that ending one assignment blocks new self-recorded entries there, preserves personal history and leaves existing entries in the original approval queue and reports. Verify that approved haircuts appear once under their service branch and once in the barber's combined totals. Test against an isolated database, never production. CI should run lint, type checks, tests and build before release.

## 12. Implementation decisions and open questions

Confirmed technologies: Next.js, Clerk, Neon PostgreSQL and Drizzle ORM. GitHub is required. Supporting libraries, Bun, Vercel, folder layout, driver, schema details and testing tools are proposed, not final implementation commitments. Cashier approval, automatic approval of manager/owner entries, owner review authority, correction policy and reporting defaults remain subject to confirmation as described in the overview. No application code, database or repository has been created by this document.
