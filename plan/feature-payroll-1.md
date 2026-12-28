---
goal: Implement individual compensation, private earnings and owner-managed payroll
version: "1.0"
date_created: 2026-12-26
last_updated: 2026-12-28
owner: EDDGIMA Hair Studios
status: In progress
tags: [feature, payroll, staff, reporting]
---

# Introduction

![Status: In progress](https://img.shields.io/badge/status-In%20progress-yellow)

Deliver the [approved payroll specification](../docs/context/payroll.md) in eleven verifiable phases. Preserve POS access, operational reporting and worker history throughout. The owner confirmed browser testing through Phase 9 and that recoveries become permanent on payroll approval.

## 1. Requirements & Constraints

- **REQ-001**: Support commission, salary and hybrid compensation. Only barbers and managers enabled as barbers qualify for commission. Share personal terms across branches.
- **REQ-002**: Keep dated terms, opening balances, approved earnings and settled statements traceable to their sources. Apply corrections after settlement as linked differences in the next open period.
- **REQ-003**: Accrue salary by calendar day and commission by approved sale. Support independent daily, Monday-through-Sunday and calendar-month schedules in Africa/Accra.
- **REQ-004**: Apply valid deductions, overpayments and advance instalments once across schedules. Recover commission first, respect the worker cap and carry unpaid or unrecovered balances forward separately.
- **REQ-005**: Require owner approval before payment, including early payments. Settle oldest approved balances first. Track worker acknowledgement, disputes and overdue status separately.
- **REQ-006**: Deliver private My Earnings, owner Payroll, dashboard summaries, in-app notifications, payslips, exports and owner-only profit after payroll.
- **SEC-001**: Enforce active Super Admin access on every management read, write and export. Derive personal access from the active session. Branch permissions confer no payroll access.
- **SEC-002**: Recheck permissions, expected versions and balances under transaction locks. Deduplicate submissions. Confirm sensitive operations, audit changes atomically and signal affected accounts only after commit.
- **CON-001**: Use integer pesewas, exact intermediate arithmetic and hundredths of a percent. Exclude automatic transfers, statutory calculations, absence automation, leave, interest and external messaging.
- **CON-002**: Keep the repository layout, installed dependencies, existing operational reports and deduction history intact. Obtain approval before new patterns, architectural changes or libraries.
- **GUD-001**: Follow AGENTS.md, the relevant installed skills, library notes and bundled Next.js guides before coding. Use semantic tokens, existing controls, server validation and accessible mobile layouts.
- **PAT-001**: Follow the transactional services, linked corrections, audit records, private refresh signals and isolated verification scripts in FILE-001 through FILE-006.

## 2. Implementation Steps

Each phase depends on the preceding phase. Execute rows in order within each phase. File groups below resolve paths relative to the repository root. New function and file names are proposed implementation targets. Confirm storage and scheduling choices before introducing new patterns.

For each phase, add its numbered verification cases to `verify-payroll.mjs` unless another script is named. For each schema extension, generate and review an additive migration in FILE-001, then verify against isolated data. Pass the phase's tests and TEST-012 before marking tasks complete. Update FILE-007 with results and record any pending browser checks separately.

### Implementation Phase 1

- GOAL-001: Save individual terms and defaults without blocking enrollment. Pass TEST-001.

| Task     | Description                                                                                                                                                                                                                                                                                                                             | Completed | Date       |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| TASK-001 | Define optional worker agreements, business defaults and dated branch shares in FILE-001. Reference worker identity, retain revisions and reject overlapping terms, invalid rates or shares that do not sum to 10,000 basis points.                                                                                                     | Yes       | 2026-12-26 |
| TASK-002 | In FILE-002 implement `saveCompensation` and `savePayrollDefaults`. Validate type, eligibility, amount, frequencies, payday, start date and cap. Default commission to weekly and recovery to 100%. Preserve missing setup separately from zero. Preview bulk changes, require change reasons and record old and new values per worker. | Yes       | 2026-12-26 |
| TASK-003 | Connect `enrollWorker`, `editWorker`, `getWorker` and `deactivateWorker` in FILE-003. Save optional terms with the worker, preserve history on role changes, stop future accrual on deactivation and keep outstanding records available to the owner.                                                                                   | Yes       | 2026-12-26 |
| TASK-004 | Extend `WorkerForm` and `saveWorker` in FILE-003. Show relevant fields only, prefill new records from defaults and flag missing setup. Add owner settings and individual or bulk rate previews to `payroll/page.tsx` and `payroll/actions.ts` in FILE-004.                                                                              | Yes       | 2026-12-26 |

### Implementation Phase 2

- GOAL-002: Reproduce personal commission for any service date. Pass TEST-002.

| Task     | Description                                                                                                                                                                                                                                                                                                  | Completed | Date       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- | ---------- |
| TASK-005 | Implement `commissionForSale` in FILE-002. Resolve the effective rate at `haircutTransactions.serviceTime` for `barberId`. Multiply `totalPesewas` by rate basis points, divide by 10,000 and round once per sale. Retain sale, branch and agreement references.                                             | Yes       | 2026-12-26 |
| TASK-006 | Implement `listCommissions` in FILE-002 using approved sales from the chosen start date. Verify `recordSale`, `voidSale` and `replaceSale` in FILE-005 preserve attribution, missing-setup sales and historical rates. Exclude superseded originals and group by service branch without joining assignments. | Yes       | 2026-12-26 |

### Implementation Phase 3

- GOAL-003: Accrue salary and commission on independent schedules. Pass TEST-003.

| Task     | Description                                                                                                                                                                                                                                                               | Completed | Date       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| TASK-007 | In FILE-002 implement `payPeriodFor` and `salaryAccruedThrough`. Use Ghana calendar boundaries and split eligible days at start, end and rate changes. Prorate each segment against the full period day count. Reconcile rounded accrual differences to the period total. | Yes       | 2026-12-26 |
| TASK-008 | Implement `salaryByBranch` in FILE-002. Apply dated equal or custom shares. Preserve the worker total down to the pesewa. Return full salary, accrued amount and amount due separately alongside commission.                                                              | Yes       | 2026-12-26 |

### Implementation Phase 4

- GOAL-004: Calculate one recoverable balance per worker across schedules. Pass TEST-004.

Migration 0027 adds opening balances and linked recovery history. The Dashboard and Staff profile preview estimated net earnings and debt. The Phase 6 approval transaction posts signed recovery changes. Adjustments to settled statements depend on Phase 7 settlement records.

| Task     | Description                                                                                                                                                                                                                                                                                                                                                             | Completed | Date       |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| TASK-009 | Add dated opening balances and recoveries linked to their worker, source and period in FILE-001. In FILE-002 implement `saveOpeningBalance` with reason, cutover date, preview and overlap rejection for salary, commission, deductions, overpayments and advances.                                                                                                     | Yes       | 2026-12-26 |
| TASK-010 | Implement `calculateEarnings` in FILE-002. Combine salary, commission and bonuses. Read active `barberDeductions` by worker and original date. Apply prior deductions, lateness, manual deductions, overpayments and due advance instalments in order. Reserve each amount once, consume commission before salary and limit recovery to the cap and available earnings. | Yes       | 2026-12-26 |
| TASK-011 | Implement `reconcileEarnings` in FILE-002. Link corrected or voided sales and deductions to prior calculations. Recompute unsettled amounts, preserve completed recoveries and post only unapplied differences after settlement. Keep remaining debt distinct from net earnings and payments.                                                                           | Partial   | 2026-12-26 |

### Implementation Phase 5

- GOAL-005: Expose earnings only to the authorized worker and owner. Pass TEST-005.

| Task     | Description                                                                                                                                                                                                                                                                               | Completed | Date       |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| TASK-012 | Implement `getMyEarnings` in FILE-002 with session-derived worker scope across branches. Return terms, daily, weekly, monthly and custom summaries, per-sale rates, accrued salary, deductions and balances. Restrict transaction commission fields in FILE-005 to the owner or provider. | Yes       | 2026-12-26 |
| TASK-013 | Add `earnings/page.tsx`, dashboard summary and transaction details in FILE-004. Wire My Earnings through FILE-006. Reuse `PeriodFilter` and `formatPesewas`. Show branch detail and an explicit missing-setup state. Add payment, advance and payslip controls as their phases land.      | Yes       | 2026-12-26 |
| TASK-014 | Use `notifyChange` in FILE-006 with affected account IDs for private payroll updates. Verify reauthorized refresh after sales, corrections and deductions. Keep payroll values out of branch signals, unrelated pages and operator responses.                                             | Yes       | 2026-12-26 |

### Implementation Phase 6

- GOAL-006: Close, preview and approve payroll. Pass TEST-006.

| Task     | Description                                                                                                                                                                                                                                                                                                                        | Completed | Date       |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| TASK-015 | Add worker periods, approvals and itemized statement history in FILE-001. Implement `closeDuePeriods` and `approvePayroll` in FILE-002. Close each elapsed period once, start the next independently, require owner review and reserve early approved accrual without approving it twice at close.                                 | Yes       | 2026-12-26 |
| TASK-016 | Implement `getPayrollOverview` in FILE-002. In FILE-004 add owner Payroll navigation, period previews, approval confirmation, filters by worker, branch, dates, type and status, staff history and dashboard totals. Distinguish In progress, Pending approval, Approved, Partially paid and Paid from overdue and disputed flags. | Yes       | 2026-12-26 |

Migration 0028 stores calendar closures and itemized approval revisions. The owner Dashboard and Payroll periods catch up elapsed windows on access. A changed unpaid statement needs a fresh review and retains the previous approval in history. Only the current total counts. Payment and dispute filters have no records until those phases land. The owner tested the approval flow in the browser.

### Implementation Phase 7

- GOAL-007: Record and reconcile payments without transferring money. Pass TEST-007.

| Task     | Description                                                                                                                                                                                                                                                                                                                       | Completed | Date       |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| TASK-017 | Add payment records, allocations, acknowledgement and resolution history in FILE-001. Implement `recordPayments` in FILE-002. Lock affected workers in stable order, recheck oldest approved balances, reject overpayment and retain one retry-safe record per worker. Support partial, bulk, early and former-worker settlement. | Yes       | 2026-12-26 |
| TASK-018 | Implement `respondToPayment`, `resolveDispute` and `correctPayment` in FILE-002. Require reasons for disputes and resolutions. Keep received and disputed amounts allocated. Preserve originals on void or replacement, reverse once and keep paid statements intact.                                                             | Yes       | 2026-12-26 |
| TASK-019 | In FILE-004 add payment review to Payroll and history to both views. Prefill the approved balance. Capture Cash, Mobile Money or Bank Transfer, date, amount, optional reference and notes, authenticated recorder and timestamp. Show Awaiting confirmation, Received or Disputed with permitted actions.                        | Yes       | 2026-12-26 |

Migration 0029 adds payment, allocation and event history. The temporary-table suite checks payment and correction retries, privacy, disputes, reversals, bulk allocations, rollback and a linked correction after settlement. Run `verify-payroll.mjs --database --concurrent` against development for the two-connection test. It creates a unique test schema and removes it in the cleanup step. The owner confirmed browser testing of payment recording and reconciliation.

### Implementation Phase 8

- GOAL-008: Integrate bonuses and interest-free advances. Pass TEST-008.

| Task     | Description                                                                                                                                                                                                                                                                                                   | Completed | Date       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| TASK-020 | Add bonus, advance and repayment history in FILE-001. Implement `awardBonus`, `issueAdvance` and `dueRepayments` in FILE-002. Require dated bonus reasons. Support full, equal or custom repayments by start date and frequency. Limit each repayment to remaining principal and available recovery capacity. | Yes       | 2026-12-26 |
| TASK-021 | Expose forms and review dialogs in FILE-004. Extend `calculateEarnings`, payroll previews, personal history and owner totals. Show recovered and outstanding amounts separately.                                                                                                                              | Yes       | 2026-12-26 |

Migration 0030 was applied to Neon development after isolated verification. TEST-008 and TEST-012 passed. The payroll suite verified the GHS 2,800 net example, three approved repayments, recovery priority after a settled correction, private histories, retries and rollback. The POS regression suite passed. The owner confirmed browser testing of Bonuses, Advances and My Earnings.

### Implementation Phase 9

- GOAL-009: Deliver private notifications and reproducible statements. Pass TEST-009.

| Task     | Description                                                                                                                                                                                                                                                                                                                                                          | Completed | Date       |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| TASK-022 | Add recipient-specific notification history and read state in FILE-001. Implement `listPayrollNotifications` in FILE-002 and the bell in FILE-006. Cover terms, payments, corrections, deductions, bonuses, adjustments and dispute outcomes for workers, plus missing setup, pending approvals, overdue balances and disputes for the owner. Deduplicate reminders. | Yes       | 2026-12-26 |
| TASK-023 | In FILE-004 render `Payslip` from the saved statement. Include branding, staff name and ID, dates, terms, revenue, earnings, recoveries, paid amount, balance and status. Add print and authorized PDF download for the worker and owner, plus monthly owner PDF summaries.                                                                                          | Yes       | 2026-12-26 |
| TASK-024 | Implement `exportPayroll` in FILE-004 with DEP-003. Generate owner-only Excel workbooks for earnings, commissions, payment history and outstanding balances. Recheck access on every download, preserve personal scope for PDF and treat free text as data in spreadsheets.                                                                                          | Yes       | 2026-12-26 |

Migration 0031 was verified on temporary tables and applied to Neon development. TEST-009 automated checks passed for private notices, read state, reminders, approval history after a sale void, print markup, scoped downloads, PDF content and Excel totals and text cells. TEST-012 passed. The owner confirmed browser testing of notifications, payslips and exports.

### Implementation Phase 10

- GOAL-010: Reconcile profit after payroll across branches. Pass TEST-010.

| Task     | Description                                                                                                                                                                                                                                                                                                                                  | Completed | Date       |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| TASK-025 | In FILE-005 extend owner `businessPerformance` with `payrollCosts` from FILE-002. Aggregate by branch before combining. Apply service branch commissions and dated salary shares. Split bonuses and retained recoveries by period commission weight. Show an unallocated total when weights are zero.                                        | Yes       | 2026-12-28 |
| TASK-026 | Extend `BusinessReport` in FILE-004 with earned salaries, commissions, bonuses, retained deductions recovered, profit after payroll, margin and comparisons. Preserve `operatingResults`. Exclude payouts and advance movements. Warn about possible duplicate payroll entries in `expenses/expense-form.tsx` without exposing payroll data. | Yes       | 2026-12-28 |

Business performance uses each worker's commission split across branches for the selected dates. The comparison period uses its own weights. Recovered deductions follow the payroll payday. The owner confirmed the report is visible in the browser. Compare and branch selection still await browser confirmation.

### Implementation Phase 11

- GOAL-011: Prove privacy, reconciliation and regression safety. Pass TEST-001 through TEST-012.

| Task     | Description                                                                                                                                                                                                                                   | Completed | Date |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---- |
| TASK-027 | Exercise two independent database connections, retries, direct requests and rollback in FILE-008. Reconcile the worked example, worker histories, payment allocations, exports, branches and consolidated totals after corrections.           |           |      |
| TASK-028 | Run all FILE-008 checks on isolated fixtures. Document migration order, recovery steps, remaining browser checks and results in FILE-007. Ask the owner to check mobile and desktop workflows in both themes. Keep incomplete checks visible. |           |      |

## 3. Alternatives

- **ALT-001**: Applying today's rate to historical revenue would rewrite previous earnings. Use dated personal terms.
- **ALT-002**: Deducting the same worker-wide amount in each branch or schedule would duplicate recoveries. Reconcile by worker before allocating branch costs.
- **ALT-003**: Charging staff payments to Expenses would duplicate earned compensation in profitability reporting. Preserve the two approved financial measures.

## 4. Dependencies

- **DEP-001**: Reuse the existing active-user authorization, transactional database, Ghana dates, worker identities, service snapshots, deduction corrections and private live updates. Follow [library notes](../docs/context/library-docs.md) and the installed skills.
- **DEP-002**: Record recoveries atomically with owner approval. Keep previews recalculable. Closing elapsed periods must catch up after missed boundaries and remain safe on retries. No scheduler or deployment change is assumed.
- **DEP-003**: The owner approved `pdf-lib` for server-generated PDF downloads and `exceljs` for Excel workbooks. Test actual PDF and Excel files alongside printing.

## 5. Files

- **FILE-001**: `src/db/schema/index.ts` and generated `drizzle/` migrations. Existing sources include `workerProfiles` (line 160), `haircutTransactions` (241) and `barberDeductions` (414).
- **FILE-002**: Proposed `src/server/services/payroll.ts` for compensation, calculations, period approvals, settlements and authorized reads. Reuse `src/server/auth/require-active-user.ts`.
- **FILE-003**: `src/server/services/workers.ts` (lines 114, 141, 304 and 444) and `src/app/(dashboard)/workers/` files `worker-form.tsx`, `actions.ts`, `[workerId]/page.tsx` and `[workerId]/edit/page.tsx`.
- **FILE-004**: Under `src/app/(dashboard)/`, proposed `payroll/page.tsx`, `payroll/actions.ts`, `payroll/payslip.tsx`, `payroll/export/route.ts` and `earnings/page.tsx`. Integrate with `layout.tsx`, `dashboard/sales-report.tsx`, `transactions/page.tsx`, `transactions/[id]/page.tsx` and `expenses/expense-form.tsx`.
- **FILE-005**: Under `src/server/services/`, check `pos.ts` (337), `transactions.ts` (81, 164, 228, 232), `deductions.ts` (36, 119), `attendance.ts` (249, 444) and `reports.ts` (215, 300, 411). Preserve existing operational behavior.
- **FILE-006**: `src/server/services/realtime.ts` and `src/components/layout/` files `app-sidebar.tsx`, `app-header.tsx` and `live-updates.tsx`.
- **FILE-007**: `docs/context/payroll.md`, `docs/context/project-overview.md`, `docs/context/architecture.md`, `docs/context/progress-tracker.md`, `docs/context/ui-registry.md` and `plan/feature-payroll-1.md`.
- **FILE-008**: Proposed `verify-payroll.mjs` plus `verify-pos.mjs`, `verify-clock-out.mjs` and `verify-live.mjs` at the repository root.

## 6. Testing

Use synthetic records in an isolated development database. Follow the guarded temporary-table pattern in `verify-pos.mjs`. Use a shared isolated test database for two-connection cases because temporary tables belong to their creating connection. Never run against production.

- **TEST-001**: Verify missing setup, 0%, 37.25%, 100%, invalid precision, ineligible roles, stale edits, future changes, bulk auditing and unchanged existing terms after default changes. Reject direct non-owner writes.
- **TEST-002**: Three GHS 500 sales at 40%, 40% and 45% yield GHS 625. Void the last to get GHS 400. Replace it with GHS 400 at the original rate to get GHS 580. Check branch visits, retries, late setup and provider versus recorder.
- **TEST-003**: GHS 3,000 monthly from day 16 of a 30-day month yields GHS 1,500. Test leap days, changes mid-period, final day, uneven branch splits and concurrent weekly commission. Sum daily accruals to the exact agreed total.
- **TEST-004**: GHS 100 earned against GHS 150 deductions leaves zero payable and GHS 50 outstanding. Next GHS 300 with GHS 20 new deductions yields GHS 230. Verify recovery caps, hybrid schedules, corrections, opening overlap rejection and late attendance approvals.
- **TEST-005**: Verify personal earnings across branches, owner access and denial for unrelated staff, including assigned managers, forged IDs, direct URLs and refreshed pages. Inspect private channels and returned transaction fields.
- **TEST-006**: Cross Ghana midnight, Sunday and month-end without an active tab. Revisit twice. Expect one closure per component, preserved unpaid balances, no double approval and no early payment beyond approved accrual.
- **TEST-007**: Pay GHS 500 of GHS 800. Expect GHS 300 outstanding on retry and dispute. Void once to restore GHS 800. Test bulk, partial and concurrent payments. Voiding a settled GHS 40 commission creates one future adjustment and leaves the original payslip intact.
- **TEST-008**: Recover GHS 600 over three GHS 200 instalments. Verify low-earnings carry, final partial repayment, bonus inclusion and zero interest. Reproduce GHS 2,800 net and GHS 1,800 outstanding in the approved example.
- **TEST-009**: Verify recipient-only notifications, read state, print layout, PDF content, Excel totals and safe text cells. Reject direct access to another worker's download. Compare a paid statement before and after a later correction.
- **TEST-010**: GHS 50,000 revenue less 8,000 expenses, 15,000 commissions, 6,000 salaries and 500 bonuses plus 1,000 recovered deductions gives GHS 21,500 and 43%. Verify zero-revenue margin, prior periods, no commission weights and branch plus unallocated reconciliation.
- **TEST-011**: Race payment against correction, approval against a rate edit and two bulk submissions. Check rollback on audit failure, no duplicate notifications, deactivation, preserved outstanding balances and denied access after role changes. Rerun all FILE-008 scripts.
- **TEST-012**: Run `bun run lint`, `bunx --no-install tsc --noEmit`, `bun run format:check` and `bun run build`. Record results and owner browser verification per slice. Do not start or fetch a development server.

## 7. Risks & Assumptions

- **RISK-001**: Mixed schedules can recover a deduction twice. Apply one limit per payday, including bonuses. Retest partial payments and overlapping schedules when adding approvals and payments.
- **RISK-002**: Confirm the Phase 6 treatment of changed unpaid totals with the owner. Before settlement, confirm how to handle a final adjustment for a deactivated worker with no next period.
- **RISK-003**: Existing staff may already have settled historical amounts. Preview included source dates and opening balances before activation to prevent duplication.
- **ASSUMPTION-001**: The user confirmed upward rounding of exact half-pesewa ties on each sale. Exclude voided sales and apply the original service-time rate to replacements. For equal salary shares the user confirmed that A receives the extra pesewa in a three-way GHS 1,000 split. Apply largest remainders first and use branch code order for ties.
- **ASSUMPTION-002**: The plan proposes routes and function names for estimation. It authorizes no infrastructure, package, database or deployment changes.

## 8. Related Specifications / Further Reading

- [Approved payroll rules and worked example](../docs/context/payroll.md)
- [Business requirements](../docs/context/project-overview.md)
- [Architecture](../docs/context/architecture.md)
- [POS decisions](feature-pos-1.md)
- [UI rules](../docs/context/ui-rules.md)
