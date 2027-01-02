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

| Table                                                       | Purpose                                                                                                                     |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `users`                                                     | Clerk identity, application role and account status                                                                         |
| `worker_profiles`                                           | Staff ID suffix, full name, phone number, UploadThing file key and enrollment details linked one-to-one to a local user     |
| `branches`                                                  | Branch details and operational status                                                                                       |
| `branch_memberships`                                        | Effective-dated worker assignments per branch, including overlapping assignments to different branches for rotating barbers |
| `barber_profiles`                                           | Barber-specific profile linked to user                                                                                      |
| `haircut_transactions`                                      | Approved or voided sales with barber, branch, operator, reference, service time and correction history                      |
| `haircut_transaction_items`                                 | Immutable service names, quantities and branch prices                                                                       |
| `service_categories`, `services`, `service_branch_settings` | Catalogue, activation, branch availability and prices                                                                       |
| `expense_categories`                                        | Legacy category references retained for pre-0024 expenses and audit records                                                 |
| `expenses`                                                  | Branch expenses and correction/void status                                                                                  |
| `barber_deductions`                                         | Worker deductions with an amount, reason, effective date and either an attendance reference or recording Super Admin        |
| `audit_logs`                                                | Administrative and financial activity history                                                                               |
| `system_settings`                                           | Business reporting configuration                                                                                            |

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
/pos
/services
/transactions
/transactions/[id]
/performance
/deductions
/expenses
/expenses/new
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

Verify active account, role and branch permissions on the server. Resolve the selected branch against current assignments. For POS reads, `requirePosOperator` checks the role and selected active branch. Managers and cashiers need a current assignment there. The owner can use any active branch. Operator access is independent of attendance. `listAvailableBarbers` and `recordSale` share `providerEligibility`. Active providers qualify through a current assignment when today's arrival is unconfirmed. Once confirmed, only an open visit at the selected branch qualifies, including for visitors. The dashboard's current attendance list still requires an open visit. Confirming an arrival refreshes the POS at the visit branch and assigned branches.

For branch-scoped staff, authorize historical reads against the transaction's original branch and the staff member's current permissions for that branch. Limit cashiers to today and managers to assigned branches. A barber's personal history is scoped by their own barber ID and can include services from former assignments or inactive branches. Branch filters on personal history further restrict that result.

Authorize deduction reads for the Super Admin and for staff viewing their own records. For personal reads, derive the worker ID from the authenticated session and enforce ownership on the server.

## 7. Database integrity and workflows

The dashboard stores a per-account branch preference in a session cookie. Each server request resolves it against current permissions. Managers and barbers use active assignments. Only the Super Admin has an all-branches view. Live clock-in independently matches the closest active shop pin within 10 metres. A visit does not create an assignment. Missed check-ins require an assignment at the requested time.

Each confirmed clock-in stores the next Ghana midnight as its exclusive end in `departed_at`. Approval uses the original arrival day. Date-scoped reads expire visits even when the app is closed and also cover older records with no end. Previous departure and review data remain historical. The existing midnight refresh updates open screens. Attendance reviews only accept pending arrivals.

Migration 0011 adds one barber profile per worker providing barber services. Migration 0013 adds `worker_profiles.manager_barber`, default false. The Super Admin can enable a manager during enrollment or editing. Eligibility requires a barber role or a manager role with this flag. Disabling the option or changing roles retains the profile and employment date. Audit the flag and save it with the worker. The primary role controls access.

Use Drizzle migrations and review generated SQL before applying it. The proposed table names in section 3 are canonical for this design. Use `SUPER_ADMIN`, `MANAGER`, `BARBER`, `CASHIER` consistently as role values. Use database enums or check constraints for statuses. Preserve original branch IDs on transactions.

Store membership start and end as timezone-aware timestamps. Treat a period as inclusive of its start and exclusive of its end. A missing end represents an open-ended assignment. Require the end to be after the start when present. Allow a barber or manager to hold overlapping memberships at different branches. Prevent overlapping periods for the same user and branch, and across branches for cashiers. Serialize membership changes for the same worker by locking the worker row in the transaction before checking period overlaps and writing changes.

Use a Neon-compatible driver supporting interactive transactions for multi-step writes (for example, the Neon serverless Pool with Drizzle). Do not assume independent HTTP queries are atomic.

- Direct enrollment — Require an active Super Admin. Create the local user, numbered worker profile, initial branch memberships and audit record in one transaction. Managers and barbers can start at multiple active branches. A cashier starts at one branch. Keep the worker pending until they redeem an expiring, single-use activation code issued by the Super Admin and set a Clerk password. Staff sign in with their Staff ID. Password recovery uses a new code issued after the Super Admin verifies the worker's identity.
- Staff IDs — Enrollment stores the initials once, taking the first letter of each space-separated or hyphenated name. PostgreSQL selects an available random number from 10 to 99 for those initials. A unique index protects the full ID, such as `EHS-IT-45`. Renaming preserves the ID. Deletion records the initials and number in the audit log to avoid reissuing a Clerk username. Sign-in uses the lowercase EHS ID as the Clerk username. Activation and password reset check both initials and number. Migration 0020 changes existing numbers and records both IDs in `STAFF_ID_RANDOMIZED` audit entries. When applying it to an environment with existing profiles, synchronize the linked Clerk usernames from those entries and verify the links before resuming sign-in.
- Assignment changes — Add or end the specified branch membership and audit the change in the same transaction. Keep memberships for other branches and retain prior periods. Past sales remain in their original branch.
- Worker profile pictures — The enrollment action authorizes the Super Admin and validates the file before uploading it to UploadThing with public-read access. Neon stores the key with the worker profile. The worker detail page still requires authorization, and anyone with the direct UploadThing photo link can view the image.
- Staff bank details — Migration 0023 adds nullable `worker_profiles.bank_details_encrypted`. The worker service uses AES-256-GCM with a fresh 12-byte nonce, a 16-byte tag and the worker UUID as associated data. The versioned payload contains the bank, optional bank branch, holder and account number. Keep `STAFF_BANK_ENCRYPTION_KEY` separate from the database and retain it through restores. Only the Super Admin can access the masked profile summary. Changes and audit metadata share a transaction. Audits record add, replace or remove without account values. Unreadable accounts stay intact during unrelated edits.
- Worker administration — The Super Admin can edit a worker's name, phone, role, avatar and branch assignments. Deleting from the directory removes the local account, worker profile and all branch memberships in one transaction and records a deletion event in the audit log. Existing foreign key references from other records block deletion.
- Staff deactivation — The Super Admin sets the account to `INACTIVE`, clears any setup or reset code, ends open branch assignments and records `WORKER_DEACTIVATED` in one transaction. The Clerk link and historical records remain intact. After commit, notify the worker, owner, former branches and any current visiting branch.
- Service catalogue — Migration 0014 adds categories, services and per-branch settings. The Super Admin saves each change with its audit entry. Prices are positive integer pesewas. A missing setting means available at the standard price. Only active categories and services are visible to an authorized POS operator at the selected branch. Migration 0021 keeps the original service ID in each sale snapshot independently of the catalogue. Permanent category deletion removes its services, branch settings and category in one audited transaction. Service photos are removed after commit.
- POS sale — Migration 0015 adds sale records and service lines. The write transaction locks and rechecks the operator, active branch, required assignment, barber eligibility and catalogue. The server calculates the total from branch prices and quantities, then saves the approved sale, service snapshots and audit entry together. Foreign keys retain referenced workers. A unique submission ID protects retries. Only a matching operator, branch, barber, payment method, total and set of lines can retrieve that submission’s original reference.
- Migration 0032 adds `haircut_transactions.payment_method`. Require `CASH` or `MOBILE_MONEY` for new POS sales. Keep null for historical sales without a recorded method. Linked service corrections copy the original method. The branch's daily POS totals include only approved sales and group any remaining amount under Not recorded.
- Corrections — Require a reason and audit entry. Managers can void same-day sales at authorized branches except services they performed. The owner can void any sale and create a linked replacement at its original service time, including on a later date. Keep the original record.
- Live updates — After commit, signal affected private Pusher channels. Reauthorize reads and refresh on reconnect. Keep drafts intact. Use fallback refresh if unavailable. See the [Phase 4 plan](../../plan/feature-pos-1.md).
- Expenses — Migration 0024 copies category names into required titles, retains historical category links and makes descriptions optional. New entries use titles alone. The server limits title suggestions to five distinct valid matches for the active branch. Cashiers can only see today’s expenses and suggestions in Ghana. They can correct only their own entries recorded today for today. The Super Admin and assigned managers may correct and void historical entries. Derive the Ghana expense date from the server creation timestamp for new entries. Ignore client dates and use the locked original’s expense date for corrections. Writes recheck the actor, active branch and assignment. Corrections lock the original, recheck ownership and dates for cashiers, and audit the cancellation and linked replacement in one transaction. Search covers titles and descriptions. Filtered totals and counts exclude cancelled entries and are available only to managers and the Super Admin.
- Automatic lateness deductions — Migration 0017 adds a unique deduction per late arrival. Migration 0018 links the existing `barber_id` column to `worker_profiles.user_id`. When a live check-in or approval confirms an arrival for a barber, manager or cashier, calculate full minutes since 08:00 on the arrival date in Ghana and multiply by 50 pesewas. Save the deduction and its audit event in the attendance transaction. The audit actor is the worker or reviewer who confirmed attendance. No existing arrivals are backfilled. Only the Super Admin and the affected worker can see the amount.
- Manual staff deductions — Migration 0019 allows an active Super Admin to record a positive amount in pesewas and a required reason for an active barber, manager or cashier. The server sets the Ghana date, checks both accounts and writes the deduction and audit entry together. Each form has a unique submission ID. A manual record has a recording administrator and no attendance or lateness fields. Preserve the original record on correction or void and append the audit event in the same transaction.
- Deduction corrections — Migration 0022 adds the voiding administrator, timestamp, explanation and unique replacement link. Lock the active original and save the void, any replacement and audit events in one transaction. A replacement uses the original worker and Ghana date. Automatic originals retain their unique attendance reference. Sum only entries without a void timestamp.

Prefer integer pesewas with safe integer or bigint handling for money. Validate amounts to two decimal places at input and avoid floating-point arithmetic. Use timezone-aware timestamps for service events and date fields for expenses where appropriate. Add composite indexes for branch/status/service time and barber/status/service time, and branch/expense date. Verify query plans as data grows.

## 8. Reporting architecture

Use deduction records for the authorized deduction view. Exclude them from haircut counts, gross revenue, operational expenses and profit/loss calculations for branch and consolidated reports.

Calculate totals using SQL COUNT and SUM over approved haircut transactions and valid expenses. Apply the viewer's authorized scope before aggregation. Group branch totals by the recorded service branch and barber totals by barber ID across the authorized service records. Aggregate directly from the transaction rows so overlapping and ended memberships have no effect on counts or revenue. Aggregate service quantities separately. Voids and replacements update the original service period. Use half-open date ranges in the configured business timezone. Use GHS, Africa/Accra and Monday-start weeks. Compute revenue and expense aggregates separately before combining to avoid join multiplication. Return zero for empty totals and null for undefined margins. Initially query source records directly; no scheduled aggregation jobs or summary tables are necessary. Introduce caching only when measured performance requires it, with authorization-aware keys and invalidation after mutations.

### Approved payroll extension

Migration 0034 adds time-off requests and daily leave rates. Attendance locks the worker before checking overlaps, arrivals and approved sales. The same worker lock coordinates POS confirmation and attendance entry with approval. Save the decision, audit and private notification together. Recheck requests on the server and scope staff history to the authenticated account. POS checks approved dates when listing and saving across all assignments.

Payroll derives leave from approved dates through the reporting day. Apply the latest effective agreement on each Ghana date to the rates saved at approval. Exclude approved off days and preserve fixed salary. Group daily sources into a separate Leave pay component on the commission schedule. Include it in gross pay, the shared payday recovery limit, settlement and statements. Use the same commission weights as bonuses for branch costs and retain costs without a basis as unallocated.

Migration 0033 adds the four level amounts to `payroll_defaults` and a nullable `level` to each compensation agreement. Null retains existing agreements and individual fixed salaries. Validate the reviewed amount against the selected level while holding the owner lock. Bulk assignments derive amounts from the reviewed settings version. Store the applicable salary or personal commission in the dated agreement. Calculations continue to read those historical terms.

Migration 0035 adds `LOCUM` and `locum_leave_pesewas` to individual compensation agreements. Migration 0036 allows commission without a leave allowance and preserves historical amounts. New and revised agreements store a null allowance. Only a Barber can receive this level. Both payment types use month-end schedules. Attendance estimates and payroll honor a historical allowance only for leave dates before 31 December 2026 in Ghana.

Follow the [payroll specification](payroll.md) and [phased plan](../../plan/feature-payroll-1.md). Phases 1 through 3 implement owner configuration, gross commission and salary accrual. Deductions from earnings and settlement follow in later phases. The existing reporting rules above continue to govern operational results.

Migration 0026 adds `payroll_defaults`, `compensation_agreements` and `salary_shares`. The single settings row supplies suggestions. Agreements store their own terms, rates and recovery limits in basis points and salary in pesewas. Absence of custom share rows means equal allocation. Custom shares must match the worker's assignments at save time and total 10,000 basis points.

For a service time, use the latest non-cancelled agreement starting at or before that instant and before any deactivation cutoff. A new effective time supersedes the preceding terms. Initial setup and future changes start at Ghana midnight. Changes taking effect today start at save time. An individual edit replaces any pending revision and preserves the cancelled row. Bulk rate changes must keep the scheduled date. Lock workers in ID order and reject stale versions before writing. Record an audit per worker in the transaction.

`commissionForSale` in `src/server/services/payroll.ts` selects the effective agreement before checking for a commission rate, so a salary-only revision stops the previous commission. Calculate from approved sale totals with exact PostgreSQL numeric arithmetic and round once per sale, with half-pesewa ties rounded up. Only the owner and service provider can read the calculated fields. `listCommissions` groups the rounded amounts by service branch in the same database snapshot as personal performance. Existing sale corrections keep the original provider, branch and time. No commission write, backfill or extra migration is needed for these views.

`getPeriodEarnings` reads the current and preceding periods in a repeatable-read transaction. Personal reads use the active account ID. Only the owner can select a worker or retrieve branch salary costs. Keep salary and commission in separate Ghana calendar windows with an exclusive upper bound. A frequency change leaves each earning in its original schedule. For inactive workers the preview ends on their last day. No accrual jobs or new tables are required.

`salaryAccruedThrough` takes the last effective revision on each eligible date, including the start and final dates. It divides the running sum of daily applicable salary rates by the full period length with integer half-up rounding. Each day's accrual is the difference between rounded totals. `salaryByBranch` groups identical dated splits before distributing whole pesewas. Use custom shares if present, otherwise use equal weights for the assignments in effect that day. Show salary without an allocation basis as unallocated.

Migration 0027 adds `payroll_opening_balances` and `payroll_recoveries`. The Super Admin can save one explained, dated total per worker and balance type. Lock the worker and recheck the first effective agreement before saving. Reject overlap with calculated earnings. Identical retries reuse the original entry. Bring unpaid salary and commission into the first agreement day as earnings and prior deductions, overpayments and outstanding advances as charges.

`getEarningsPreview` reads the worker's effective history in one repeatable-read snapshot. `listPayrollDeductions` and `listCommissionSources` trace corrections to the original source. `calculatePaydays` combines all earnings on each payday, multiplies by the latest applicable recovery rate and rounds down once. Spend that shared limit on commission, salary and then bonus. `calculateEarnings` carries each remaining charge forward once. Only the two latest windows for each schedule are displayed.

Migration 0028 adds `payroll_periods` and `payroll_approvals`. On an owner Dashboard or Payroll periods visit, `getPayrollOverview` loads sources in batches and groups them by worker. `closeDuePeriods` catches up elapsed Ghana calendar windows, including periods without sales. The worker and component period key identify a single closure. No scheduler is required. Closing and viewing leave recoveries unchanged.

`approvePayroll` checks the active Super Admin and locks the worker. It recalculates the full payday in a serializable transaction and compares the reviewed version before saving. A revision contains all salary days, sales, opening earnings and deductions included in that approval. Use the latest matching revision once, including any early accrual. Keep earlier revisions for history. The recovery period includes a revision suffix after `#`. `applyRecoveries` posts signed changes per earning and original charge source. The recovery rows, approval and audit entries commit together before the private refresh signal.

Migration 0029 adds `payroll_payments`, `payment_allocations` and `payment_events`. A submission identifies one group with one external payment per selected worker. Lock workers in ascending ID order, validate reviewed balances again and allocate against the oldest approved outstanding payday first. Include early payments when reviewing the final amount. A failed entry rolls back the entire group and its audit records. Notify the owner and affected accounts after commit.

Acknowledgements and disputes leave allocations in place. A void or replacement excludes the original once. A replacement links to the original and allocates the corrected entry in the same transaction. `getPayments(true)` scopes worker history to the authenticated account and omits internal notes. Settled statements keep their itemized snapshot. Link later differences to the source approval, carry unrecovered overpayments forward and apply the recovery limit before reducing future net pay.

Migration 0030 adds `payroll_bonuses` and `payroll_advances`. The owner records a dated bonus with a reason or an interest-free advance already issued outside the app. Each submission ID identifies a single entry. The write and audit record share a transaction. A bonus contributes to gross pay on its date and shares that payday's recovery limit with commission and salary.

`dueRepayments` calculates cumulative principal due from the first repayment date. Equal instalments distribute spare pesewas to the earliest dates. Fixed instalments stop at the remaining principal. Monthly dates use the original day or the last day of a shorter month. Prior overpayments take precedence over advances. Unpaid amounts carry forward without interest. Only approved signed entries in `payroll_recoveries` reduce the outstanding advance balance. Group them by advance and payday for the owner's and worker's histories.

Migration 0031 adds `payroll_notifications` with a unique recipient and event pair. Write each notification in the transaction that changes payroll or deductions. The owner Dashboard and Payroll periods review also catch up missing setup, pending approvals and overdue balances. The bell reads 20 items per page. Every read and read-state update is scoped to the active account. Live refresh signals carry no notification content.

New approvals save the worker's name and staff ID. Earlier approvals use the current profile. Build payslips from an approval revision, its referenced agreement versions and the original sale totals, even after a void. Show active payment allocations for that payday. The print view and PDF share the same statement lines. `/payroll/export` authorizes each request and sends private, uncached attachments. A worker can request only their own approval ID. Monthly PDF and Excel exports require an active Super Admin. They use the latest approved revision per worker and payday. The payment sheet uses payment dates and keeps reversed records visible with zero active value.

`getMyEarnings` takes a reporting range and page. It derives the worker from the active account independently of branch selection and request IDs. It uses the same repeatable-read snapshot as the payroll preview. Select salary from rounded daily differences and commission from approved sales by service date. Group commission by service branch. Show valid deductions by effective date and recoveries by payday. Page the combined sale and deduction history after computing totals. The account and owner channels deliver empty refresh signals. The refreshed page checks access again.

Use the worker identity across roles and branches. Match approved sales to the provider at the original service time. Match deductions by worker and effective Ghana date. Maintain separate salary and commission schedules with a shared history of amounts recovered. Preserve settled statements and link later adjustments to their sources. Reconcile the owner's branch totals plus any unallocated amounts to the consolidated result.

`businessPerformance` reads `payrollCosts` for each requested period in the sales and expenses snapshot. Use the service date for commission, daily accruals for salary, the award date for bonuses and the payday for signed recovery postings. Count manual, late and opening deduction recoveries. Exclude estimated recoveries, overpayments, advances and payment records. Allocate each worker’s bonuses and retained deductions using that worker’s period commissions across all branches before applying the selected branch. Keep amounts without a basis in the consolidated total. Operational profit remains unchanged.

Authorize payroll separately from branch reports. Only the Super Admin can administer compensation or see other workers' earnings. Derive personal access from the active session, including downloads and notifications. Keep amounts out of live change signals. Save financial changes and their audit records together.

## 9. Security and operational controls

The read-only `/audit-logs` report uses `listAuditLogs` in `src/server/services/audit-logs.ts`. It requires an active Super Admin before loading rows or filter choices. It searches event and staff identifiers, staff names, actions and sale references. Dates include the final Ghana day. The recorded branch filter uses the event’s branch ID, including inactive locations. Multi-branch assignment changes and business-wide events have no single branch. Results use event time and ID for stable ordering and a server-side page size of 20.

The report returns an explicit selection of snapshot fields. Access codes, hashes, bank account values, phone numbers, coordinates, file keys and internal payment notes are excluded. Staff and branch labels use current directory names. New activations and password resets record the worker as actor in the same transaction as code consumption. As with other audit actors, a referenced worker is retained and can be deactivated. Earlier redemptions are not backfilled. Clerk changes and database commits remain separate operations.

Validate all inputs on the server using the proposed Zod library. Use parameterized Drizzle queries, least-privilege database credentials, secure transport, verified Clerk webhook signatures and replay-safe processing. Do not expose secrets in client bundles or logs. Audit administrative and financial mutations in the same transaction as the change. Restrict audit access and avoid logging credentials or unnecessary personal data. Rate-limit sensitive public endpoints as appropriate. Provide accessible error, loading and empty states without leaking internal details.

## 10. Environment and deployment

Use Bun as the package manager and commit its lockfile. Maintain separate development and production Clerk instances and Neon databases or branches. Use the [environment template](../../.env.example) and [local setup instructions](../../README.md#local-setup).

Vercel is the proposed host. Configure environment variables in the hosting platform, run reviewed migrations as a controlled release step, and smoke-test authentication, branch access and financial workflows. Configure database recovery according to the selected Neon plan and test restoration. Optional receipt uploads require a separate private object-storage solution; do not store large files directly in PostgreSQL by default.

## 11. Testing strategy

Cover Super Admin authorization for worker enrollment, verified identity before access and multiple initial barber assignments. For deductions, cover owner-only recording, invalid amounts and missing reasons, audit history, each staff role viewing its own deductions and denial of access to another worker's deductions. Verify that deduction records leave haircut counts, gross revenue, expense totals and profit/loss totals unchanged in branch and consolidated reports.

Use proposed Vitest and Playwright tooling. Unit-test permission policies, monetary calculations and assignment period boundaries. Integration-test overlapping cross-branch barber assignments, rejection of same-branch overlaps, concurrent membership changes, enrollment, service-time eligibility, concurrent voids, idempotency and audit atomicity. End-to-end test each role, pending/suspended access, direct unauthorized URLs and mutations, and a barber rotating between two branches. Verify that ending one assignment removes operator access there and preserves personal history and reports. Verify that approved haircuts appear once under their service branch and once in the barber's combined totals. Test against an isolated database, never production. CI should run lint, type checks, tests and build before release.

## 12. Implementation decisions and open questions

Confirmed technologies: Next.js, Clerk, Neon PostgreSQL and Drizzle ORM. GitHub is required. Supporting libraries, Bun, Vercel, folder layout, driver, schema details and testing tools are proposed, not final implementation commitments. The [Phase 4 plan](../../plan/feature-pos-1.md) records confirmed POS decisions.
