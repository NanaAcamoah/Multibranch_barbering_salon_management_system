# Project progress tracker

**Current phase:** Phases 6 and 7 are implemented. The user reported testing both phases.

**Approved extension:** [Staff compensation and payroll](payroll.md) now includes Phase 10 of the [payroll plan](../../plan/feature-payroll-1.md). These phase numbers are local to the payroll plan.

**Phase 7 regression checklist** — On mobile and desktop, open Audit logs as the Super Admin. Search a sale reference, change the recorded branch and dates, expand a correction and check paging. Confirm a manager, cashier and barber have no sidebar link and opening `/audit-logs` returns them to their dashboard. Check keyboard access and both themes.

**Other pending checks** include leave balances, deduction voids, POS payment spacing, the Staff sidebar link, the Live Cameras placeholder and on-site verification of the 10-metre clock-in radius.

## Setup

| Item                                            | Status                                                           |
| ----------------------------------------------- | ---------------------------------------------------------------- |
| Local Next.js starter scaffold                  | Starter content removed from the home route                      |
| Git and GitHub repository setup                 | GitHub remote configured and branch policy workflow present.     |
| Business requirements and proposed architecture | Drafted                                                          |
| Clerk development setup                         | Development keys verified and browser sign-in confirmed.         |
| Application configuration for Neon and Drizzle  | Pooled client and direct migration verified on Neon development. |
| Logo-based color palette and UI rules           | Documented                                                       |
| UI foundation implementation and build planning | Route groups and global theme tokens in place                    |
| Vercel React Best Practices skill               | Installed for Codex and listed in `AGENTS.md`                    |
| Local setup documentation and formatting checks | README, environment template, and formatting check in place.     |

## MVP implementation

| Milestone                                                                        | Status                                                                                                    |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Authentication, Super Admin bootstrap and authorization                          | Development bootstrap and dashboard access verified                                                       |
| Branch management and switching                                                  | Owner, manager and barber switching implemented. User confirmed switching works in the browser.           |
| Worker and barber enrollment by the Super Admin                                  | The user verified staff enrollment and Staff ID sign-in on mobile and desktop.                            |
| Barber profiles and multi-branch assignments                                     | Automatic profiles, scoped directory, optional employment start dates and assignment history implemented. |
| Attendance                                                                       | The user verified GPS attendance. Clock-in, clock-out, missed punches and reviews are implemented.        |
| [Phase 4 POS, service catalogue, sales and reports](../../plan/feature-pos-1.md) | Slices 4.1 through 4.6 implemented. The user verified live Pusher updates.                                |
| Revenue, expenses and operational profit/loss                                    | Approved revenue, expenses, profit or loss and margin on the owner and manager dashboards.                |
| Staff deductions and personal history                                            | The Super Admin can record, correct and void deductions. Workers see their own history and active totals. |
| Role-specific dashboards and reporting                                           | Phase 6 implemented. The user reported testing the update.                                                |
| Audit logging, security verification and automated tests                         | Phase 7 implemented. Local and database checks passed. The user reported testing the update.              |
| Production release                                                               | Not started                                                                                               |

## Documentation updates

- Added Super Admin Audit logs and recorded staff activation, password reset and the affected worker on attendance reviews. Staff and branch form actions now authorize before validation. No schema migration or historical backfill was required.
- Reviewed authorization across staff, branches, catalogue, attendance, sales, expenses, deductions, reporting, payroll, exports and live subscriptions. The audit checks exercise real account guards with simulated Clerk identities, including denied account states, non-owner direct requests, code reuse, failed reset rollback and sensitive field exclusion. Two database connections verified duplicate sales, competing voids and stale assignments.
- The isolated attendance, POS, audit and payroll suites passed, including independent payment submissions, financial reconciliation, audit rollback, PDF and Excel checks. Pull requests run type checks and account, live-update and payroll tests. The database job is manually triggered on trusted branches with a dedicated test secret. See [verification instructions](../../README.md#database-checks). Hosted CI and signed-in browser tests were not run here.

- Phase 6 adds direct dashboard links for authorized staff, sortable Sales by barber and 20-row sales tables. The selected dates and business comparison survive paging. The personal branch, day and week tables have independent pages. Sorting and paging leave the full report totals and highlights unchanged.
- Rendered checks passed for seven role and assignment combinations, role-specific sales sections, activity map links, workforce paging, empty results and five review links. The live-update suite covers sorting, comparison links and a 41-row report shrinking to two pages. TypeScript, lint, formatting and the production build passed.
- The full temporary-table POS suite passed, including role and branch scope, Ghana period boundaries, workforce attendance, expense totals and profit after payroll. The script restarts the empty temporary sales table’s identity before testing reference numbers to isolate them from rolled-back leave fixtures.

- Added annual balances directly below approved leave dates in Request history. A rendered page check confirmed two January 2027 balances were visible with the form still on 31 December 2026 and no staff selected. Browser confirmation is pending.

- Added a 21-day annual leave allowance per worker across branches. Requests, approvals and edits check each calendar year separately. Approved off days are excluded and unused days expire at year-end. Staff and the Super Admin can see balances in Attendance. Temporary-table tests passed for year-end splits, exhausted balances, pending approvals, off days, edits and payroll. Rendered markup checks passed for 0, 1 and 21 days remaining. Browser confirmation is pending.

- Opening a notification from the shared bell marks it as read for the signed-in account and updates the unread count. The bell keeps the manual read controls and respects canceled navigation. The user reported testing this behavior in the browser.

- Removed the Locum Barber daily leave allowance from enrollment, Edit staff and pay summaries. Commission-based leave is unpaid from 31 December 2026. Leave requests, historical earnings, fixed monthly salaries and other staff levels are unchanged. Migration 0036 applied to Neon development.

- Tightened the Cash and Mobile Money spacing in the POS Sales today card. Offline layout checks compared 24 examples across eight card widths, including large amounts and older sales without a payment method. Card heights stayed unchanged and amounts remained aligned. Signed-in browser verification is pending.

- Added Locum Barber to individual enrollment and Edit staff. Commission and daily leave allowance are editable per barber. Fixed monthly salary continues during leave. Both arrangements pay at month-end. Migration 0035 applied to Neon development. The user reported testing Locum Barber in the browser.

- Added Super Admin leave editing from Request history and Pending Requests. Edits preserve the worker, approval status and approved rates. Saving rechecks the request version, dates, attendance, sales, overlapping requests and recorded leave payments. The edit, audit history and worker notification save together. The user reported testing leave editing in the browser.

- Fixed a reset after **Review time off** that cleared the Super Admin’s staff selection and hid the estimate or error. An isolated Chrome test reproduced the issue and verified that review preserves the selection, edits invalidate the estimate, errors stay visible and a successful save clears the form. Temporary-table time-off tests passed. Confirmation in the signed-in app is pending.

- Restored the 10-metre clock-in radius for all branches. The server, phone location checks and branch map share this setting. The automatic retry and attendance rules are unchanged. Both active development branches have saved pins with no overlap between their 10-metre areas.
- Simulated phone and temporary-table tests accepted locations 8 and 10 metres from the nearest shop and rejected 10.01 metres. Retry, duplicate prevention, missed check-ins and lateness tests passed. On-site phone verification is pending.

- Clock-in now prefers consecutive readings that agree and retries once with a fresh location watch after a missing or out-of-range reading. The two sampling windows share a 20-second budget. Staff messages omit distance and accuracy values. The server still checks the nearest active shop within 5 metres, records server time and discards coordinates. The branch editor reminds the Super Admin to verify the pin.
- Simulated phone and temporary-table checks covered automatic retry, cancellation, weak readings, permission denial, distance-free messages, the inclusive 5-metre boundary, duplicate protection and lateness deductions. Both active development branches have distinct, nonzero pins. The user reported testing the updated clock-in flow.

- Simplified the password rejection message during staff setup and reset. The existing validation and sign-in flow are unchanged.

- New and revised agreements use month-end salary and commission. Existing schedules remain in effect until revised. Payroll settings supplies the recovery limit for new staff. Staff and Super Admin dashboards show monthly estimates before payments and separate advance repayments from deductions. Commission uses service dates, including weeks that cross month-end. No database migration is required.
- Local and temporary-table payroll tests passed for month-end setup, legacy schedules, cross-month commissions, recovery limits, payments and exports. TypeScript, lint, formatting and the production build passed.
- The user confirmed browser testing of the monthly payroll dashboards and compensation forms.

- Moved **Sales overview** above **Business overview** on the Super Admin dashboard.

- Added the Super Admin business overview, today’s attendance and links to five review queues. **Workforce performance** reports current assignments, attendance, services, revenue and commission by branch, role, staff member and period. Past assigned days without a check-in are informational. The report makes no attendance or payroll changes.
- The temporary-table POS suite verified owner access, branch visits, approved time off and workforce totals. Commission matched GHS 15,000 across branches and GHS 9,000 at the selected branch. Rendered markup checks covered filters, pagination and all five review links. TypeScript, targeted lint, formatting and the production build passed. Mobile and desktop browser checks are pending.

- Widened the Branch and Location columns below the `sm` breakpoint. The branch table scrolls horizontally and keeps the full address and map link. The user confirmed the mobile layout works.

- Switched attendance to one clock-in per Ghana day. Confirmed arrivals store the next midnight as the end, including missed check-ins approved later. Existing attendance records are preserved. Manual departure and departure review are retired. My performance now shows days present, days late, leave, off days and active lateness deductions.
- Temporary-table tests covered the midnight reset, location boundary, duplicate prevention, missed check-in reviews, lateness deductions and approved time off. Live update tests covered midnight refresh and POS cart retention. The user reported testing the clock-in-only update.

- Implemented Attendance leave and off-day requests with Super Admin decisions, notifications, date checks and POS exclusion. Migration 0034 applied to Neon development. Added configurable leave rates, daily leave earnings, payroll costs and statement lines. Fixed salary continues on both types of approved time off. The user reported testing the Leave & Off Days screens in the browser.
- Attendance, POS, time-off and payroll tests on isolated tables passed alongside form markup, lint, TypeScript, formatting and production build checks. A Branch Manager’s three-day request with one approved off day earned GHS 240. The payslip showed two paid dates and repeated payroll reads preserved the same gross amount.

- Added level selection for enrollment, edits and bulk changes. Payroll settings controls the probationary monthly salary and Entry Level, Middle Level and Branch Manager personal commission rates. Existing agreements keep their terms until explicitly reassigned. Migration 0033 applied to Neon development. Browser verification is pending.
- The temporary-table payroll and POS suites, TypeScript, lint, formatting and production build passed. Checks covered the four level previews, fixed cashier pay, stale rate rejection, dated changes, salary shares and settlement of older hybrid agreements.

- Added required Cash or Mobile Money selection, confirmation and transaction history labels. Sales today shows the selected branch’s approved amounts by method. Service corrections keep the original method. Migration 0032 applied to Neon development. Browser verification is pending.
- The temporary-table POS suite, TypeScript, lint and production build passed. After a void and correction, GHS 110 cash and GHS 215 Mobile Money reconciled to GHS 325. Simulated checkout covered switching payment methods, retrying and resetting after success.

- Payroll Phase 10 adds profit and margin after payroll to the owner’s **Dashboard → Business performance** report. Comparisons use the same calculation for both periods. The all-branches report separates unallocated amounts. The expense form warns about counting staff pay twice. No migration was needed.
- The temporary-table POS and payroll suites, lint, TypeScript, formatting and production build passed. TEST-010 produced GHS 21,500 profit and a 43% margin. Branch figures reconciled with unallocated amounts, including a prior period with zero revenue. Rendered checks covered comparisons, the zero-revenue dash, branch visibility and the expense warning.
- The owner confirmed the Phase 10 report is visible in the browser. Compare and branch selection still await browser confirmation.

- Payroll Phase 9 adds private notification history, printable payslips and PDF downloads. The owner can download monthly summaries and a four-sheet Excel workbook from **Payroll → Exports**. Migration 0031 was verified on temporary tables and applied to Neon development.
- Payroll, POS, attendance and live-update checks passed alongside lint, TypeScript, formatting and the production build. Tests reopened PDF and Excel files, verified totals and safe text cells, rejected another worker's download and confirmed that a settled sale void preserved the paid payslip.
- The owner confirmed browser testing for payroll Phase 9. Phase 10 covers owner reporting and profit after payroll.

- Payroll Phase 8 adds **Payroll → Bonuses** and **Payroll → Advances**. The owner reviews dated bonuses and interest-free advances. Staff see their own history in **My Earnings**. The bonus date is its payday. Approved repayments reduce principal and any unpaid amount carries forward.
- Migration 0030 was verified in isolation and applied to Neon development. The worked example produced GHS 2,800 net and GHS 1,800 outstanding after a GHS 1,000 payment. Schedule checks cover three GHS 200 instalments on GHS 600, low earnings, a partial final instalment and zero interest.
- The payroll and POS suites, lint, TypeScript, formatting and production build passed. A GHS 40 correction on a settled commission left GHS 760 available for an advance on a GHS 800 payday.
- The owner confirmed browser testing for payroll Phase 8 and approved installing `pdf-lib` and `exceljs` for Phase 9.
- Payroll Phase 7 adds **Payroll → Payments** for recording payments made outside the app. Staff see their own payment history in **My Earnings**. The owner can review disputes, confirm an entry, void it or record a linked replacement. No money is transferred.
- Migration 0029 was verified in isolation and applied to Neon development. The payroll and POS suites passed. A GHS 500 payment against GHS 800 left GHS 300 after a retry and dispute. Voiding it restored GHS 800. A settled GHS 40 commission void produced a single future adjustment. Two concurrent GHS 600 submissions against GHS 760 recorded one payment, leaving GHS 160. The isolated concurrency schema was removed.
- The owner confirmed browser testing for payroll Phase 7.

- Payroll Phase 6 adds owner review and approval at **Payroll → Payroll periods**, Dashboard totals and Staff history. Migration 0028 passed temporary-table checks and was applied to Neon development. Elapsed periods close on the next owner Dashboard or Payroll periods visit. Approval saves the itemized statement, signed recovery changes and audit entries together. No payment is recorded.
- Phase 6 passed the temporary Neon payroll and POS suites, lint, TypeScript, formatting and production build. Tests covered Sunday and month-end catch-up, repeat submissions, early accrual, stale approvals, signed changes after voids, audit rollback, rendered filters and combined staff totals.
- The owner confirmed browser testing of the Phase 6 payroll approval flow. Phase 7 covers recording and reconciling payments made outside the app.

- The owner confirmed browser testing for payroll Phases 3–5, covering salary, net earnings and My Earnings.

- Payroll Phase 5 adds **My Earnings** at `/earnings` for staff. The signed-in account controls all reads across branches. The date filter changes gross salary and commission, deductions, recovery totals and activity. The overall preview stays separate. The owner uses Payroll and individual Staff profiles. The owner confirmed permanent recovery at approval, which is the next phase. No schema change was required.
- Phase 5 passed the isolated payroll and POS suites, including forged worker filters, rounding across subperiods, branch totals, corrected sales, pagination, private refresh signals and channel revocation. Server markup checks with fixtures covered the missing-setup state, invalid dates, pagination and owner redirect. Lint, TypeScript, formatting and the production build passed.

- Payroll Phase 4 adds opening balances and net earnings previews. Migration 0027 passed temporary-table checks and was applied to Neon development. The shared cap applies once per payday, including bonuses. GHS 100 against GHS 150 left GHS 50 outstanding, followed by GHS 230 net on GHS 300 with GHS 20 in new charges. Opening balances require owner access, a reason and a date before the first agreement. Reading the preview never records a recovery. Only owner approval will trigger permanent recovery. Bonus entry, scheduled advances, payments and saved statements belong to later phases.
- The Phase 4 local and isolated Neon suites passed, including the combined payday limit, bonus eligibility, opening balance overlap, owner access, retry safety, audit rollback and credits after voids. Lint, formatting, TypeScript and the production build passed.

- Payroll Phase 3 adds **Gross earnings** on the worker Dashboard and the owner's Staff profile. Salary includes eligible Ghana calendar days. Commission stays on its own sale-based schedule. The owner can inspect branch salary amounts. The user approved the extra pesewa going to A in a three-way GHS 1,000 split. No migration was needed.
- Phase 3 passed local and temporary-table checks in `verify-payroll.mjs`, including a GHS 1,500 half-month salary, leap days, daily reconciliation, rate and branch changes, final-day eligibility, owner privacy and a weekly-to-monthly commission change. TypeScript, lint, formatting and the production build passed.

- Payroll Phase 2 calculates gross commission from each approved sale using the provider's agreement at service time. The owner and provider can see the rate and amount in Transactions. My performance shows combined and branch totals before deductions. The user approved rounding exact half-pesewa ties upward and confirmed the commission display works in the browser.
- The expanded POS suite verified that a retry earned commission once, operators could not read another worker's commission and a replacement retained the original agreement. TypeScript, lint, formatting and the production build passed.
- Temporary-table checks in `verify-payroll.mjs` verified late setup, cancelled revisions, salary-only and 0% rates, exact rounding, service-time boundaries, historical earnings after deactivation, access and branch totals. Three sales produced GHS 625, a void reduced that to GHS 400 and a replacement gave GHS 580. Rendered markup checks covered the gross commission card and branch table.

- Payroll Phase 1 adds optional commission, salary and hybrid agreements during enrollment and editing, owner-only Payroll, business defaults, bulk commission changes, dashboard setup warnings and current and scheduled terms on staff profiles. Applied migration 0026 to Neon development after verifying the migration on temporary tables. No agreements were backfilled. Earnings calculations and recovery of deductions are later phases.
- `verify-payroll.mjs` passed local checks for decimal rates, schedules, branch shares, change reasons and rendered markup. Its `--database` mode passed isolated checks for permissions, worker enrollment, default changes, bulk updates, stale submissions, scheduled rates, audit rollback and deactivation. The POS regression suite, lint, TypeScript, formatting and production build passed. The user confirmed that Phase 1 compensation setup works in the browser.

- Updated the POS with a searchable barber picker, branch-specific **Popular** services, paginated cards and an editable cart. The mobile summary expands for quantity changes. Simulated checks with 50 barbers and 200 services covered search, filtering, pagination, changing barbers, cart quantities and stale reviews. The Neon temporary-table suite passed, including branch ranking, inactive services and the 30-day cutoff. The user confirmed the updated POS works in the browser.

- The Super Admin’s Services page now shows category counts and opens one category at a time. Saving a category or service reopens the relevant category. Rendered markup checks passed for collapsed and expanded states, unknown category IDs, service counts, grouping, inactive categories and empty categories. Temporary-table checks verified save redirects, including moves between categories. Browser verification is pending.

- Services now preview a code from the category and service name. The server assigns a unique code on save, using numeric suffixes starting at 2 for duplicates. Edits preserve assigned codes and fill missing ones. This uses the existing unique constraint from migration 0025. The catalogue checks in `verify-pos.mjs` passed for all 11 examples, duplicate handling, edits, ignored form overrides and audit history. Browser verification is pending.

- Added a **Compare** switch to the Super Admin’s Business performance report. It starts with Previous period when enabled and hides comparison controls and indicators when disabled. Rendered markup checks passed for both states, reporting dates, previous and custom comparisons across period changes and owner-only visibility. Browser verification is pending.

- Super Admin expense search now runs 300 ms after typing stops. Clearing the search keeps the date range. The first page, matching total and count refresh together. Simulated typing and temporary-table checks passed for rapid input, clearing, manual submission, reset, title and description matches, date and branch scope, empty results and totals. Browser verification is pending.

- Removed dates from expense forms and confirmation dialogs for every role. The server assigns the Ghana date at save time and preserves the original date on corrections. Historical date filters and report grouping remain available. Browser verification is pending.
- Temporary-table checks verified automatic dates without form input, ignored past and future dates, new expenses at Ghana midnight and corrections across days. Formatting, lint, TypeScript and the production build passed.

- Replaced expense categories with free-text titles and branch suggestions. Migration 0024 preserved both development expense titles and the GHS 42.00 total. Description and receipt reference are optional. Search includes cancelled entries, with only valid expenses counted for the Super Admin and managers. Cashier history and suggestions cover today in Ghana and corrections are limited to their own entries today. Browser verification is pending.
- Temporary-table tests in `verify-pos.mjs` passed for branch-scoped suggestions, duplicate titles, title and description search, totals across pages, future dates, Ghana midnight, cashier ownership, linked corrections, voids, audit rollback and dashboard calculations.

- Cashiers can open **Expenses**, view history, record expenses and correct entries at their assigned active branch. Voiding expenses, managing categories and viewing operating results remain restricted. Browser verification is pending.
- Temporary-table tests in `verify-pos.mjs` passed for cashier expense recording, linked corrections, audit attribution, branch restrictions, denied voids, category permissions and operating totals. TypeScript, lint, formatting and the production build passed.

- Replaced the Super Admin’s Staff directory toggle with a role dropdown. Manager and cashier filters use the directory URL, and Barbers only keeps the existing branch selection and assignment history. Managers who also cut hair appear in both relevant views. Browser verification is pending.

- Added optional encrypted bank details to staff enrollment, editing and the Super Admin profile view. Migration 0023 is applied on Neon development. Temporary-table tests passed for validation, masking, access restrictions, replacement, removal, stale edits, missing keys and audit privacy. TypeScript, lint, formatting and the production build passed. Browser verification is pending. Automatic payments and account verification remain outside this change.

- Redesigned **Business performance** with a compact financial summary, full-width trend chart and activity row. Comparison arrows appear only when a reference period is selected and a value changes. The heatmap and highlights share a row on wide screens. The regular dashboard keeps its existing cards. Browser verification is pending.

- The Super Admin dashboard has a **Business performance** button. Only this report loads the additional queries and Recharts graphs. **Back to dashboard** returns to the regular view. In the report, current weeks, months and years run through today in Ghana. Previous period compares corresponding elapsed dates, completed presets compare full periods, and custom ranges use the same number of preceding days. Owners can also choose a separate comparison day or range. Staff dashboards keep their existing filters and scope.
- The owner report groups approved sales by service time and recorded branch, counts voids separately and aggregates unvoided expenses by date. Single-day trends use hourly revenue and customers. Expenses and profit remain daily. The report includes a customer heatmap, branch breakdown, barber totals and highlights. Browser verification is pending.
- The temporary-table suite in `verify-pos.mjs` passed for the standard dashboard, owner comparisons, branch scope, staff restrictions, single days, partial weeks, month ends, leap years, empty days and expense-only losses.

- Formatted the Drizzle journal and migration 0022 snapshot for CI. Both files retain the same JSON data.
- The user verified deduction corrections, live Pusher updates, GPS attendance, and staff enrollment and Staff ID sign-in on mobile and desktop.

- Added a Super Admin-only **Live Cameras** sidebar link and “Coming up soon” page. Camera integration is on hold. Browser verification is pending.

- Added **Deactivate** to the Super Admin’s Staff quick actions. It removes the staff member from active lists, blocks access to protected features, clears outstanding access codes and ends open branch assignments. The profile, Staff ID and operational history remain available for reports and audits. Permanent deletion still requires an unlinked account. The user confirmed staff deactivation works in the browser.
- Temporary-table checks in `verify-pos.mjs` passed for Super Admin permissions, two branch assignments, audit rollback, repeated submissions, access code removal, directory and POS visibility, preserved sales, attendance and deductions, and permanent deletion of an unlinked account.

- Applied migration 0022 to Neon development. The Super Admin can correct or void automatic and manual deductions with a required explanation. Corrections keep the worker and date and link the replacement to the original. History excludes cancelled amounts from totals. Attendance retains the original arrival and links to the deduction history. The user verified corrections. Browser confirmation of voids is pending.
- Temporary-table checks in `verify-pos.mjs` and `verify-clock-out.mjs` covered permissions, stale submissions, audit rollback, original dates, zero totals, attendance visibility and unchanged branch and consolidated financial reports.

- Managers and cashiers can open the POS and record sales at their assigned active branches regardless of clock-in status. The server rechecks the operator’s assignment when saving. Barber selection, attendance and deductions are unchanged. Browser verification is pending.

- Renamed the dashboard’s **Transactions** card to **Sales**. The approved sale count and revenue calculation are unchanged.

- Added **Sales today** to the POS alongside customers and services. The amount uses the dashboard’s gross revenue calculation and GHS formatting for the selected branch and Ghana business day. Voided sales are excluded.

- Restored **Transactions** alongside **Customers served** on the dashboard. Both cards show the approved sale count for the selected branch and period. POS and My performance are unchanged.

- Added today’s customer and service totals above the POS barber list. The dashboard, barber cards and My performance label the approved transaction count as customers served. Each sale counts once, including sales with multiple services. Browser verification is pending.
- Temporary-table checks confirmed one customer for a four-service sale after retry. Voids, replacements, branch restrictions, checkout and the Ghana midnight reset passed. Simulated live updates, lint, type checks, formatting and production build passed.

- Shortened the POS sale review reminder to “You can record this sale now.” The dashboard and deduction rules are unchanged.

- Removed the unconfirmed clock-in label from POS barber cards. The sale review reminder and recording rules are unchanged.

- Replaced the category and service edit labels in **Services** with pencil icons. Each link names the item for screen readers and matches the adjacent delete button’s touch target.

- POS now permits sales for active assigned barbers and opted-in managers before a confirmed arrival. A confirmed visit limits recording to that branch until clock-out or Ghana midnight. Operators still need their usual access. Sales leave attendance and lateness deductions unchanged. Offline clock-in and sync remain future work. Browser verification is pending.
- Temporary-table tests verified that a sale at 8:30 am created no attendance or deduction. Approving an 8:10 am arrival at 10:00 am produced one GHS 5.00 deduction. Retrying the sale returned the original reference. Checkout, branch rotation and simulated live updates passed, including keeping the cart when a clock-in arrives during review.

- Removed the Branch overview heading and the total, active and inactive branch cards from the Super Admin dashboard. The branch selector and sales reports are unchanged.

- Fixed optional service photos. Blank file inputs pass Server Action validation, while deliberately selected empty images still show an error. The form omits the placeholder and its message. Services and POS retain the scissors fallback. Verified the multipart submission locally and passed temporary-table checks for creation without a photo, adding a photo, retaining it on edit and removing it. Browser verification is pending.

- Applied migration 0021 to Neon development. Super Admins can permanently delete a service or a category and its services from **Services**. Temporary-table checks passed for sold services, populated and empty categories, branch settings, mock photo cleanup, manager denial, stale confirmations, repeat attempts, audit rollback and unchanged sale items. Browser verification is pending.

- Applied migration 0020 to Neon development and verified the four linked Clerk development usernames. Staff IDs use a random number from 10 to 99, unique per set of initials. The migration logged each change and kept attendance, sales, deduction and assignment counts intact. A temporary migration with 20 profiles and enrollment checks for matching initials and duplicate submissions passed. Browser sign-in with a new Staff ID still needs verification.

- Combined Workers and Barbers under **Staff**. The Super Admin can enroll staff and filter for barber profiles. Managers retain their assigned branch view. **Staff ID** replaces **Worker ID** in the interface. Existing IDs, sign-in, routes and permissions are unchanged.

- Attendance now displays the shift start as “8:00 am” in the clock-in notice and late arrival details. The Ghana time zone and deduction calculation are unchanged.

- Applied migration 0019 on Neon development. The Super Admin can add a deduction for any active worker with a positive GHS amount and required reason. The combined history has worker and date filters for the Super Admin and private date filters for staff. Automatic 08:00 lateness deductions are unchanged.
- Temporary-table checks in `verify-pos.mjs` covered all worker roles, owner-only recording, personal history, amount and reason validation, suspended accounts, repeat submissions and audit rollback. Branch and consolidated sales, expenses and profit remained unchanged.

- Applied migration 0018 on Neon development. The 08:00 Ghana start and 50 pesewas per completed minute apply to barbers, branch managers and cashiers. Managers who also work as barbers receive one deduction per confirmed arrival. Each worker sees only their own amounts. Browser verification is pending.

- Applied migration 0017 on Neon development. [Automatic barber lateness deductions](project-overview.md#512-staff-deductions) use 08:00 Ghana time and 50 pesewas per completed minute. Confirmed check-ins and approved missed arrivals save the deduction and audit event together. Existing confirmed attendance is unchanged. Browser verification is pending.
- Temporary-table tests in `verify-clock-out.mjs` and `verify-pos.mjs` passed for early arrivals, the first full minute, visiting barbers, other staff roles, later approvals, rejected requests, retries, departure reviews, manager privacy and rollback on audit failure.

- Applied migration 0016 to Neon development. The Super Admin manages shared expense categories. Managers and the Super Admin can record, correct and void expenses at an active branch in scope. Corrections keep the original and link a replacement. Each change and its audit record are saved together.
- The dashboard aggregates valid expenses separately from approved sales for the selected dates and branch. The Super Admin can also view consolidated totals. The user confirmed the workflows work in the browser. Device coverage was unspecified.
- Temporary-table checks in `verify-pos.mjs` passed for expense access, category permissions, invalid inputs, retries, cross-branch corrections, audit rollback, linked replacements and voids. Dashboard checks covered profit, losses, zero revenue, negative margins and consolidated totals.

- Slice 4.6 adds private Pusher channels and sends empty change signals after committed writes. Visible tabs refresh every 15 seconds without a working subscription. Follow the [Pusher setup](library-docs.md#pusher-channels) before checking real delivery across devices.
- `verify-live.mjs` simulated two authorized devices and an unrelated account, duplicate events, failed delivery, repeated reconnect attempts, denied subscriptions, focus, hidden tabs and Ghana midnight. It also checked draft quantities and blocked stale sale confirmations. Temporary-table checks in `verify-pos.mjs` covered private channel permissions, revoked assignments, sale recipients and rollback.

- Barbers can find their own transactions by date across all branches. A single date shows that day in Ghana. An optional end date includes the full range. The user confirmed date filtering works. Other roles retain their existing filters.

- Added sales reports and My performance using existing transaction, service and attendance records. The dashboard uses the selected branch. Personal performance includes all branches. Totals use original service dates and stored prices, count voids separately and include hours from confirmed departures. The user confirmed the dashboard and My performance work.
- Temporary-table checks in `verify-pos.mjs` covered role and branch access, Ghana midnight, Monday-start weeks, month and year boundaries, custom ranges, empty periods, historical prices and completed hours. A failed replacement left GHS 360.00 intact. The successful correction changed that service day to three sales, 11 services, GHS 325.00 and two voids.

- Transactions now supports scoped history, detail links, filters and pagination. Managers can void same-day sales at assigned branches except services they performed. The Super Admin can void or replace an approved sale after checkout. A replacement keeps the original branch, barber and service time. Existing services keep their saved prices. New services use the current branch catalogue. Migration 0015 already supports these changes.
- Temporary-table checks in `verify-pos.mjs` passed for role restrictions, date and branch filters, pagination, overlapping voids on one connection, restricted worker deletion, price checks, linked replacements and rollback on audit failure. The user confirmed Transactions works in the browser. Device coverage was unspecified. Concurrent voids across separate database connections remain untested.

- Applied migration 0015 to Neon development. The POS records approved sales with a unique reference, original service names and prices, a submission ID and an audit entry. The user confirmed that POS sale entry works.
- Temporary-table tests in `verify-pos.mjs` confirmed that three GHS 30 cuts and a GHS 20 trim produce one sale, four services and GHS 110. A new GHS 40 price required reconfirmation and left the original price intact. Tests also covered forged totals, invalid quantities, provider and operator checkout, manager self-service, branch exclusions and failed audit rollback. Two overlapping submissions shared one test connection and returned one reference. Separate database connections remain untested.

- Applied migration 0014 to Neon development. The Super Admin can manage categories, service photos, standard prices, branch availability and overrides in **Services**. The POS catalogue checks operator access and filters inactive or excluded services. The user confirmed that Services works.
- Temporary-table checks in `verify-pos.mjs` passed for owner-only management, operator access, price validation, branch defaults and exclusions, overrides, reactivation, stale edits and rollback on audit failure. Image validation and cleanup used a simulated UploadThing client.

- Applied migration 0013 to Neon development. A Super Admin can enable **Also works as a barber** for a manager. Turning it off retains the profile. The POS server checks distinguish providers with confirmed open attendance from authorized operators. The POS screen comes in Slice 4.3.
- Temporary-table tests in `verify-pos.mjs` covered enrollment, edits, audits, branch scope, visiting providers, cashier restrictions, pending and approved arrivals, checkout, duplicate arrivals and midnight expiry. TypeScript, lint and production build passed. Verify the manager checkbox and directory on desktop and mobile.

- The user confirmed that clock-out works. On-site phone verification of the 5-metre boundary remains open.

- Verified migration 0012 on Neon development. Staff can clock out within 5 metres of their original branch on the same Ghana business day. Missed clock-out requests retain the time and reason after validation errors. Approved departures show time worked in personal and daily attendance. Tests with temporary tables and simulated locations covered the distance boundary, wrong and inactive branches, duplicate submissions, prior-day corrections, review permissions, rejection, resubmission, stale reviews and audit privacy. On-site phone verification remains pending.

- Clock-in now shows the estimated distance to the nearest active shop when the device reports a location outside the 5-metre limit. Simulated clock-ins with a mock database confirmed that 5 metres still succeeds, 5.01 metres displays “just over 5 metres”, and rejected attempts save nothing. Laptop browser verification is pending.

- Fixed the PR and preview build failure on `/barbers`. Branch selection now waits for the authenticated request before loading the database client. Prerendering can run without `DATABASE_URL`. Protected requests still require the database connection.

- Applied migration 0011 to Neon development and verified existing barbers have profiles. Enrollment and role changes maintain the profile. Branch selection is scoped to each account. The owner may select all branches. Managers see active barbers in the selected assigned branch. Barbers see their own profile and history.
- Live clock-in records the closest active shop within 5 metres regardless of assignment. It preserves the selected branch and access rights. Missed check-ins still require a valid assignment at the arrival time. Checks with temporary tables and simulated users and locations covered enrollment, edits, branch switching, ended assignments, directory and review scope, inactive shops, the 5-metre boundary, duplicate arrivals and audit writes. Lint, TypeScript and the production build passed. The user confirmed branch switching works in the browser. On-site phone verification of GPS check-in remains pending.

- Retired previous worker IDs for sign-in, activation and password reset. Updated all three linked Clerk development usernames without changing passwords. Verified each EHS username resolves to its original account and each prior username is absent. Applied migration 0010 to Neon development. Form tests with simulated Clerk and temporary database tests confirmed rejection of old IDs without consuming valid codes. Live browser sign-in verification is pending.

- Changed worker IDs to `EHS-IT-01` format. Migrated and checked three existing profiles in Neon development, preserving their numbers and prior sign-in IDs. The next number is 04. Tests on temporary tables with simulated Clerk accounts covered matching initials, name edits, sign-in mapping, activation, password resets and rejection of incorrect IDs. Live browser sign-in verification is pending.

- Added optional guarantor name and phone number to worker enrollment, editing and details. Applied the migration to Neon development. Tests on temporary tables covered enrollment with and without a guarantor, incomplete and invalid entries, edits, removal and audit privacy. Browser verification is pending.

- Simplified the branch directory to show a linked location name or **View on map** for saved pins. Tested the location cell with saved names, successful lookups, unavailable credentials, service failures and missing coordinates. The local key also returned a name for public coordinates in Accra.

- Reduced the shared check-in radius from 10 to 5 metres. With simulated locations and a mock database, the clock-in action accepted 4.99 and 5 metres. At 5.01, 7 and 10 metres it asked staff to move closer and saved nothing. On-site phone verification is pending.

- Reduced the check-in radius from 50 to 10 metres around the shop pin for the branch map, staff form and server. On-site phone verification is pending.

- Branch lookup checks up to five results, skips unrelated amenities and selects the nearest named street or locality. Verified the directory and editor with the saved pin and a live Geoapify response. Lookup failures now show a reason. Removed the address lookup credit line from the directory, form and sidebar. Browser verification and review of [provider attribution requirements](library-docs.md#geoapify) are pending.

- Added street, neighbourhood and town suggestions for new and previously unnamed shop pins. The Super Admin can save a location name without changing the pin or attendance radius. Verified the branch lookup with the encrypted local configuration and a live Geoapify response for a public location in Accra. Browser verification on Vercel is pending.

- The shop map, staff form and server now share a 50-metre check-in radius. Both forms use the best available location within 20 seconds. The server checks distance without a separate phone accuracy requirement. Staff who cannot check in get retry and missed check-in guidance. On-site phone verification is pending.

- Updated **Use my location** on the new and edit branch forms. A reading within 50 metres selects the shop immediately. After 20 seconds the form uses the best valid reading with an accuracy warning. The optional map shows one shop pin and the existing check-in area. Staff check-in rules are unchanged. Phone browser verification is pending.

- Replaced manual branch location entry with a shop pin from GPS or the map. A nearby street address is suggested when the optional Geoapify key is configured. Branches without a street address can still save and use the pin for attendance. Browser and live address lookup verification are pending.

- Worker check-in waits for a more accurate reading when the first phone reading is too rough. The server still checks phone accuracy and distance from the saved branch. Worker phone verification is pending.

- Added a phone location dot, an accuracy circle, and a shop check-in boundary to the branch map. The server and map use the same 100-metre check-in radius. Staff phone verification at the entrance and inside the shop is pending.

- Branch location capture fills readings within 50 metres. If a good reading does not arrive within 20 seconds or location access is denied, the branch form opens a map. Owners can also open the map directly and tap the shop entrance to fill the coordinates before saving. Phone browser verification is pending.

- Added **Use current location** to the branch form. An owner at the shop can fill the attendance coordinates from their phone, then save the branch. Manual entry remains available. Phone browser verification is pending.

- Added self-service phone check-in in the staff portal and applied the attendance migration to Neon development. The server checks branch assignment and proximity, records the arrival in Ghana time, and keeps one arrival or pending correction per worker per day. Workers can request missed check-ins, and owners and assigned managers review exceptions. Branch coordinates are configured in the branch editor. Phone browser verification is pending.

- Displayed the signed-in worker's enrollment photo in the dashboard account button, with the Clerk avatar as a fallback. A dashboard reload picks up photo changes made by the Super Admin. The worker photo was confirmed in the browser.

- Kept email signup and sign-in in the staff portal. Pending email accounts see a message to contact the Super Admin for their Worker ID and activation code.

- Split worker password setup and reset into code verification and password entry. Saving the password checks the code again and consumes it on success.

- Reduced the worker password minimum to 8 characters for activation and reset.

- Worker sign-in was confirmed in the browser. Replaced the password visibility text button with an eye icon inside the field.

- Shortened newly issued worker codes to 12 characters in three groups. The password setup form accepts pasted codes with or without separators, checks the code format as the worker types and offers a password visibility control. Verified activation, password reset and rejection of invalid, expired and reused codes against temporary development records.

- Enabled username sign-in and made email optional in development Clerk. Verified account creation, password verification and password reset on a temporary account with a hyphenated username and no contact identifiers.

- Added a Worker ID and password route and applied the access code migration to Neon development. The Super Admin issues a single-use code from the worker profile for activation or password reset. Codes expire after 24 hours. Activation keeps the original role and branch assignments.

- Standardized worker IDs to `EG-0001` format. Applied the four-digit limit in Neon development and corrected the sole worker's ID to `EG-0001`. Verified that the next ID is `EG-0002`.

- Switched new worker avatars to public-read access. A live UploadThing test uploaded and retrieved a temporary photo and then deleted it.

- Changed the Workers delete action to permanently remove the local account, profile and branch assignments. The audit log retains the deletion event. A test on temporary Neon tables verified permanent removal, repeat submission and rollback when another record references the worker.

- Added photo selection, upload-in-progress and saved feedback to worker forms. A new private upload test confirmed that the configured UploadThing app is still on the free plan. The form reports that cause when UploadThing rejects the upload.

- Made worker photos optional, added a clear retry or skip path when a photo fails to upload, and added enrollment confirmation with the worker ID. An integration test on temporary Neon development tables verified the directory entry, branch membership, audit record, duplicate-submit protection and Super Admin authorization. Browser verification is pending.

- Installed the UploadThing Next.js skill for this project and documented how the worker avatar flow uses the UploadThing v7 server SDK.

- Moved the avatar to the top of the worker forms and replaced the visible file input with a photo button.

- Increased the avatar upload limit to 5 MB for worker enrollment and editing.

- Added an avatar preview to enrollment and icon actions for viewing, editing and deleting workers. Deletion disables the account, removes the worker from the directory and ends their current assignments while preserving history.

- Added private UploadThing profile pictures to the enrollment form and worker details. Applied the file-key migration to Neon development. The live upload reached UploadThing, which rejected private storage on the configured free plan.

- Added Super Admin worker enrollment, database-generated worker IDs and a branch assignment editor. Enrollment saves the pending account, worker details, memberships and audit record together. Assignment edits retain ended memberships and preserve the worker ID. Applied the migration and verified the worker ID and membership constraints on Neon development. Browser verification is pending.

- Added a button to the dashboard header that switches between Light and Dark on each click. The selected theme persists across visits in the same browser.

- Installed next-themes in the root layout. Light is the default, and both themes use the shared theme tokens.

- Centered the branch edit page within the dashboard content area.
- Removed the duplicate Branch directory panel from the dashboard and expanded the branch overview. Branch directory rows use a compact ellipsis menu for quick actions.
- Added quick actions to the branch directory for editing, activating, and deactivating branches. Branch names now appear as plain text.
- Applied the branch and audit log migration to Neon development. Super Admin branch creation, editing, activation, and deactivation save the change and its audit entry together.
- Installed shadcn/ui primitives and added the Super Admin branch directory, create and edit screens, and branch selection. Staff branch switching depends on branch assignments.
- Widened the dashboard for desktop layouts and added live branch totals and directory actions for the Super Admin. Installed the Vercel Web Design Guidelines skill and reviewed the dashboard against its bundled rules. Browser verification is pending.
- Grouped the dashboard’s branch actions in a directory panel aligned with the branch totals.
- Added the shared dashboard sidebar, mobile drawer, and header. Dashboard is available to active accounts, and Branches appears for the Super Admin. Browser verification of navigation and collapse is pending.
- Added the `users` schema for Clerk identity links, application roles, and account status. Applied the migration and verified the constraints on Neon development.
- Merged Clerk user registration through a signed webhook and the signed-in staff portal. Local sign-in synchronization was verified. Live webhook delivery remains unverified.
- Added a development command to bootstrap the single Super Admin using a verified Clerk identity. Browser verification confirmed the owner can open the dashboard and a pending user is redirected to their account status page.
- Sign-in and sign-up synchronize the Clerk identity and redirect from the server action. The portal delays the progress message for quick sign-ins. The updated sign-in flow was verified in the browser.
- Simplified the signed-out staff portal with an inline, underlined sign-up action and a pointer cursor on hover.
- Added pull request checks for lint, formatting, and the production build on `development` and `main`.
- Redesigned the home route as a responsive EDDGIMA staff portal with centered branding and sign-in introduction, a haircut photo visible from the `lg` breakpoint, and the existing Clerk controls. Browser verification is pending.
- Added Bun commands to encrypt and decrypt the local `.env` file using Dotenvx. Next.js commands load the encrypted values in memory.
- Moved the App Router to `src/app/` and scaffolded `(auth)`, `(onboarding)` and `(dashboard)`.
- Applied the shared color tokens and Inter. The stylesheet follows the system theme and supports root theme classes.
- Bundled Inter 4.1 with its license and configured Next.js to load it locally.
- Added direct worker and barber enrollment by the Super Admin alongside self-enrollment and approval.
- Added barber deductions with required reasons to the MVP requirements, proposed architecture and acceptance criteria.
- Confirmed that barbers can view their own deductions and that deductions are excluded from expense and profit reports.
- Documented light and dark color tokens based on the EDDGIMA logo and checked contrast for the specified token pairs.
