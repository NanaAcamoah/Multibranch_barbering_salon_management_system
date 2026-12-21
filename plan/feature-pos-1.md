---
goal: Phase 4 POS, service catalogue, transactions and live reporting
version: "1.0"
date_created: 2026-12-18
last_updated: 2026-12-21
owner: EDDGIMA Hair Studios
status: In progress
tags: [feature, pos, attendance, reporting, realtime]
---

# Introduction

![Status: In progress](https://img.shields.io/badge/status-In%20progress-yellow)

The owner approved the Phase 4 POS scope and Pusher dependencies. These six slices replace the earlier haircut approval and custom price proposals.

## 1. Requirements & Constraints

- **REQ-001**: Record service amounts only. Exclude payment methods, settlement, receipts, discounts, free services, price editing at the POS and ordinary backdating. Automatically approve each sale. Omit the haircut approval queue. Retain attendance reviews.
- **REQ-002**: The Super Admin can operate any active branch and cannot be a barber. Managers and cashiers need a current assignment at the selected active branch. Operator attendance does not determine POS access. Barbers cannot operate the POS.
- **REQ-003**: Offer active assigned barbers and opted-in managers before today's arrival is confirmed. A confirmed arrival restricts the provider to the visited branch until clock-out or Ghana midnight, including visitors. A sale leaves attendance, deductions and operator permissions unchanged. Managers can record their own services.
- **REQ-004**: The Super Admin manages categories, services, optional images and descriptions, activation, availability and branch price overrides. Default to every branch and the standard price. Preserve history through deactivation.
- **REQ-005**: One sale belongs to one barber. Support multiple services and positive whole quantities. Count each sale once and sum quantities for service counts. Preserve the original names, prices, branch, operator, barber, time and unique reference.
- **REQ-006**: Super Admins can void any approved sale. Managers can void same-day sales in their authorized branch except services they performed themselves. Require confirmation, reason and audit history. Preserve voided sales and exclude them from totals. Super Admins can replace a sale after clock-out while preserving the original service time.
- **REQ-007**: History covers all branches for owners, assigned branches for managers, today's current branch for cashiers and personal history across branches for barbers. Show individual performance to barbers and opted-in managers.
- **REQ-008**: Update statistics as sales and voids commit. Use GHS, Africa/Accra, Monday-start weeks and service dates. Start a new day at local midnight without a closing operation.
- **SEC-001**: Authorize every read, mutation and private subscription on the server. Keep credentials out of the client and Git. Keep financial and personal data out of notifications.
- **CON-001**: Preserve current Clerk, Drizzle, Neon and dashboard patterns. Use integer pesewas, server timestamps, foreign keys and transactional audits. No paid service upgrades.
- **GUD-001**: Use semantic tokens, existing shadcn controls, accessible feedback, keyboard support and mobile layouts. Follow the bundled Next.js guides. Leave browser checks to the user.
- **PAT-001**: Run tasks in order within each slice. Each slice requires its predecessor. Generate and review Drizzle migrations before applying to development. Update docs/context/progress-tracker.md and docs/context/ui-registry.md and run TEST-006 after every slice.

## 2. Implementation Steps

### Implementation Phase 1

- **GOAL-001**: Establish manager barber eligibility and separate operator access from service eligibility. Pass TEST-001.

| Task     | Description                                                                                                                                                                                                                                  | Completed | Date       |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| TASK-001 | Align docs/context/project-overview.md, architecture.md and ui-rules.md with REQ-001 through REQ-008, including the new attendance exception for service providers.                                                                          | Yes       | 2026-12-18 |
| TASK-002 | Add a manager barber opt-in flag in src/db/schema/index.ts, default false. Update enrollWorker and editWorker in src/server/services/workers.ts and the workers/worker-form.tsx checkbox. Preserve prior profiles and history when disabled. | Yes       | 2026-12-18 |
| TASK-003 | Update getBarberProfiles in src/server/services/barbers.ts. Use REQ-002 and REQ-003 in src/server/services/pos.ts for listAvailableBarbers, requirePosOperator and recordSale. Check today's confirmed attendance before assignments.        | Yes       | 2026-12-21 |

### Implementation Phase 2

- **GOAL-002**: Deliver the Super Admin catalogue and branch pricing. Pass TEST-002.

| Task     | Description                                                                                                                                                                                                                                                           | Completed | Date       |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| TASK-004 | In src/db/schema/index.ts add service_categories, services and service_branch_settings. Enforce positive prices and one settings row per service and branch. A missing row means available at standard price.                                                         | Yes       | 2026-12-18 |
| TASK-005 | Add saveCategory, saveService and getBranchCatalogue in src/server/services/catalogue.ts. Audit changes. Validate optional images before server upload using the existing worker photo pattern. Exclude disabled categories, services and unavailable branch entries. | Yes       | 2026-12-18 |
| TASK-006 | Build services/page.tsx, services/actions.ts and services/service-form.tsx under the dashboard route group. Expose management only to the Super Admin. Add the Services link and breadcrumb.                                                                          | Yes       | 2026-12-18 |

### Implementation Phase 3

- **GOAL-003**: Record a confirmed, duplicate-safe sale from a responsive POS. Pass TEST-003.

| Task     | Description                                                                                                                                                                                                                                                                                                                                              | Completed | Date       |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| TASK-007 | Add haircut_transactions and haircut_transaction_items in src/db/schema/index.ts. Store REQ-005 snapshots, a unique sequence reference formatted as TXN-000001, unique submission ID, APPROVED or VOIDED status, void metadata and unique replacement link. Restrict deletion of referenced workers. Index branch and barber by status and service time. | Yes       | 2026-12-18 |
| TASK-008 | Implement recordSale in src/server/services/pos.ts. Lock and recheck operator, barber, attendance, active branch and catalogue rows. Recompute totals from server prices with checked integer arithmetic. Reject changed quotes for reconfirmation. Insert sale, lines and audit together. Return the existing authorized result on identical retries.   | Yes       | 2026-12-18 |
| TASK-009 | Build pos/page.tsx, pos/pos-form.tsx and pos/actions.ts. Require a specific branch. Show barber photos, names and today's approved sale counts, category filters, search, service images with fallback icons, quantities and a mobile bottom summary. Confirm barber, services and total. Clear only after success.                                      | Yes       | 2026-12-18 |

### Implementation Phase 4

- **GOAL-004**: Deliver scoped transaction history, voids and linked replacements. Pass TEST-004.

| Task     | Description                                                                                                                                                                                                                           | Completed | Date       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| TASK-010 | Add listTransactions and getTransaction in src/server/services/transactions.ts. Apply REQ-007 before search, date, branch, barber and status filters. Paginate by service time and ID. Protect direct detail reads.                   | Yes       | 2026-12-19 |
| TASK-011 | Implement voidSale and replaceSale in the same service. Lock the original approved sale, enforce REQ-006 and audit each change. Commit the void and replacement together. A failed replacement leaves the original approved.          | Yes       | 2026-12-19 |
| TASK-012 | Build transactions/page.tsx, transactions/[id]/page.tsx and transactions/actions.ts. Show reference, line items, total, branch, barber, recorder, time, status, reason and linked corrections. Use AlertDialog for void confirmation. | Yes       | 2026-12-19 |

### Implementation Phase 5

- **GOAL-005**: Reconcile dashboard and personal statistics with approved sales. Pass TEST-005.

| Task     | Description                                                                                                                                                                                                                                                                                                         | Completed | Date       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| TASK-013 | Implement getSalesSummary and getMyPerformance in src/server/services/reports.ts. Aggregate sale amounts separately from item quantities and hours. Use inclusive start and exclusive end timestamps. Count voids separately.                                                                                       | Yes       | 2026-12-19 |
| TASK-014 | Extend dashboard/page.tsx and add performance/page.tsx. Default to Today. Offer yesterday, current and previous week and month, current year and custom dates within REQ-007. Show transactions, services, gross revenue and voids. Show active barbers to operators and revenue per barber to owners and managers. | Yes       | 2026-12-19 |
| TASK-015 | Show own trends by day and week, popular services, branches and worked hours on My performance. Label generated revenue separately from earnings. Update layout.tsx, app-sidebar.tsx and app-header.tsx with role-aware links for POS, Transactions and My performance. Retain existing management permissions.     | Yes       | 2026-12-19 |

### Implementation Phase 6

- **GOAL-006**: Synchronize authorized devices without interrupting sales. Pass TEST-006 and TEST-007.

| Task     | Description                                                                                                                                                                                                                                                                           | Completed | Date       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| TASK-016 | After dependency approval, configure DEP-002 in package.json, bun.lock, .env.example and docs/context/library-docs.md. Add POST in src/app/api/pusher/auth/route.ts. Validate active user, socket and requested private account, owner or branch channel against current permissions. | Yes       | 2026-12-19 |
| TASK-017 | Add notifyChange in src/server/services/realtime.ts. Publish change signals after sale, void, correction, catalogue, worker eligibility and attendance commits. Scope recipients to affected users and branches. Isolate delivery failures from successful writes.                    | Yes       | 2026-12-19 |
| TASK-018 | Add src/components/layout/live-updates.tsx to the dashboard layout. Share one connection per tab, unsubscribe on scope changes, coalesce refreshes, resync on reconnect, focus and Ghana midnight. Preserve cart state, flag invalid selections and apply ASSUMPTION-003.             | Yes       | 2026-12-19 |

Live verification is pending. After configuring Pusher, record a sale on one device and check the dashboard on another. Change a price while a sale is open and verify that the cart survives and the operator must review the new price.

## 3. Alternatives

- **ALT-001**: The user selected Pusher over continuous 15-second polling for normal operation.
- **ALT-002**: Automatic approval and midnight rollover eliminate manual sale reviews and closing.
- **ALT-003**: A manager opt-in preserves the single application role and existing branch permissions.

## 4. Dependencies

- **DEP-001**: Reuse Clerk, Neon, Drizzle, UploadThing, Bun, existing UI primitives and the shared dashboard.
- **DEP-002**: Proposed new dependencies are pusher for server publishing and authorization and pusher-js for browser subscriptions. Use Pusher Channels Sandbox. Keep PUSHER_APP_ID and PUSHER_APP_SECRET server-only. Expose only NEXT_PUBLIC_PUSHER_APP_KEY and NEXT_PUBLIC_PUSHER_APP_CLUSTER. No account creation or dependency installation during planning.

## 5. Files

- **FILE-001**: Dashboard page and form paths above are relative to src/app/(dashboard)/. Shared navigation files are under src/components/layout/.
- **FILE-002**: src/db/schema/index.ts, drizzle/ and drizzle/meta/ contain schema and generated migrations.
- **FILE-003**: src/server/services/ contains the authorized read and mutation services. Follow verify-clock-out.mjs for isolated Bun tests in verify-pos.mjs.

## 6. Testing

- **TEST-001**: In temporary tables verify manager opt-in and removal, visiting barbers, unassigned operators, owner exemption, pending and approved arrivals, checkout and midnight expiry. Retest one arrival per day.
- **TEST-002**: Verify owner-only edits, image validation, inactive category exclusion, default availability, branch exclusions and price overrides. Confirm historical sales survive edits.
- **TEST-003**: Sell three services at GHS 30 each plus one at GHS 20. Expect one transaction, four services and GHS 110.00. Test simultaneous retries, invalid quantities, forged totals, changed prices, checkout during confirmation and failed audit rollback.
- **TEST-004**: Test every role against direct history and mutation requests, manager self-void denial, concurrent voids, owner replacement after checkout, original time preservation and restricted worker deletion.
- **TEST-005**: Compare daily, weekly, monthly, yearly and custom totals with known records across branches. Test midnight, Monday, historical price changes, voids, replacements and empty periods.
- **TEST-006**: Run bun run lint, bun run tsc --noEmit, bun run format:check, bun run build and git diff --check. Request user browser verification on mobile and desktop. Never start or query a development server for visual checks.
- **TEST-007**: Simulate subscription denial, disconnection, missed publishes, duplicate events, revoked access and recovery. Verify two authorized devices converge and a third unauthorized account cannot retrieve data. Check that a draft survives refresh.

## 7. Risks & Assumptions

- **RISK-001**: The free tier allows 100 concurrent connections and 200,000 daily messages. Each publication and recipient delivery counts. Monitor usage and retain fallback refresh. Never upgrade automatically.
- **RISK-002**: A publication can fail after commit. Recover from authorized database reads and keep sale submission independent of Pusher availability.
- **ASSUMPTION-001**: Managers can void and re-enter an eligible same-day sale under normal POS rules. Reserve original-time replacements for the Super Admin. Use historical prices for unchanged original services and require confirmation of current catalogue prices for newly added services.
- **ASSUMPTION-002**: A manager who is a barber can view personal performance across branches separately from management history. A pending missed clock-out leaves attendance open until resolved.
- **ASSUMPTION-003**: While disconnected or unconfigured, refresh visible screens every 15 seconds. Reconcile every five minutes while connected to recover missed signals. Stop background polling in hidden tabs.

## 8. Related Specifications / Further Reading

- [Project overview](../docs/context/project-overview.md)
- [Architecture](../docs/context/architecture.md)
- [UI rules](../docs/context/ui-rules.md)
- [Pusher Channels pricing and message counting](https://pusher.com/channels/pricing/)
- [Private channel authorization](https://pusher.com/docs/channels/using_channels/private-channels/)
