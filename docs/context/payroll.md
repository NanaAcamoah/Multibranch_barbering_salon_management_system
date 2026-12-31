# Staff compensation and payroll

EDDGIMA Hair Studios approved this extension on 26 December 2026. The [implementation plan](../../plan/feature-payroll-1.md) tracks delivery. The [project overview](project-overview.md) remains the reference for POS, attendance, staff access and operational reports.

## Access and setup

The Super Admin manages agreements, approvals, payments, corrections, disputes, bonuses, advances, settings and exports across all branches. Only the owner can compare workers or view profit after payroll. A manager's branch access never grants access to another person's compensation. Each compensated worker can see their own earnings, download their own statements and respond to their own payments.

| Staff level    | Eligibility                           | Initial terms                    |
| -------------- | ------------------------------------- | -------------------------------- |
| Probationary   | Barber or manager enabled as a barber | GHS 2,000 monthly, no commission |
| Entry Level    | Barber or manager enabled as a barber | 30% of personal service sales    |
| Middle Level   | Barber or manager enabled as a barber | 33% of personal service sales    |
| Branch Manager | Manager enabled as a barber           | 35% of personal service sales    |
| Locum Barber   | Barber only                           | Individual commission or salary  |

The Super Admin selects Locum Barber during enrollment or in Edit staff. Choose a custom commission percentage and enter a positive daily leave allowance in GHS, or enter a positive fixed monthly salary. Both pay at month-end. Locum terms are individual and cannot be assigned through bulk settings. Use the allowance effective on each approved leave day. Salary continues during leave without extra leave pay.

Cashiers and managers who do not provide services use individual fixed salaries. Preserve earlier agreements, including salary plus commission, until a new agreement takes effect. Assigning a level replaces both pay components. A pay level grants no access permissions.

- Offer optional **Compensation** fields on enrollment and editing. Show **Setup required** to the owner when absent. Keep POS available and preserve sales until setup. A configured 0% is distinct from missing terms.
- The Super Admin sets level rates from 0% to 100% and a positive probationary monthly salary with up to two decimal places in Payroll settings. Apply commission to the provider’s services across branches. New and revised agreements pay salary and commission on the last day of each Ghana calendar month. Existing agreements keep their saved schedules until revised.
- Set a start date and salary branch shares. Payroll settings supplies the maximum recovery percentage for first-time setup. Individual and bulk revisions retain the worker's saved limit. Changing defaults leaves existing agreements intact.
- Preview individual and bulk level changes, including the effective date and financial impact. Require a reason, confirm and audit the old and new values per person. Allow future changes. Preserve earlier rates.
- On first setup, include eligible sales and deductions from the chosen start date. Record dated, explained opening balances for earlier unpaid salaries or commissions, deductions, advances and overpayments. Exclude overlap with calculated history.
- On deactivation, end new accrual, retain financial history and allow the owner to settle the balance. Access stays blocked.

## Earnings and recovery

Use GHS, integer pesewas and Ghana business dates. A day ends at Ghana midnight. Weeks run Monday through Sunday. Months follow the calendar.

1. Credit each approved sale to the service provider using the stored total and rate applicable at service time. Round each sale's commission to the nearest pesewa with exact half-pesewa ties rounded up. Two commissions of GHS 12.375 contribute GHS 12.38 each and GHS 24.76 together. Exclude voids. Use the original service time for replacements. A cashier recording a sale receives no service credit.
2. Accrue salary by eligible calendar days in each period. Prorate on joining, leaving or changing salary mid-period. Show the full agreement, earnings through today and amounts due separately. Continue fixed salaries on approved leave and off days.
3. Add one-time bonuses with an amount, date, reason and audit history.
4. Apply outstanding deductions, automatic lateness, manual deductions, prior overpayments and scheduled advance repayments in that order. Use only valid charges. Keep the existing 8 am Ghana start and GHS 0.50 per full late minute.
5. Apply the worker's recovery limit, initially 100%, once per payday across commission, salary and bonuses due together. Round the limit down to whole pesewas. Recover from commission first, then salary, then bonuses. Carry unrecovered amounts forward. Net payable cannot fall below zero. Track each recovery once across schedules.
6. Subtract valid payments from net earnings to show the outstanding balance. Preserve amounts already paid if a correction reduces earnings. Record the difference as a linked future adjustment.

| Worked example                    |    GHS |
| --------------------------------- | -----: |
| Salary                            |  1,500 |
| 40% commission on GHS 4,000       |  1,600 |
| Bonus                             |    200 |
| Gross earnings                    |  3,300 |
| Prior, late and manual deductions |   −180 |
| Overpayment adjustment            |    −20 |
| Advance instalment                |   −300 |
| Net earnings                      |  2,800 |
| Already paid                      | −1,000 |
| Outstanding                       |  1,800 |

Issue interest-free advances separately. Allow repayment in full, equal instalments or a custom amount with a frequency and start date. Show principal, repayments and outstanding balance.

## Periods and payments

Salary and commission accrue through the current Ghana day. The dashboard shows commission by service date. Its monthly pay estimate includes accrued earnings with paydays in the current month, including bonuses and leave pay. It excludes opening earnings and shows advance repayments separately from other deductions. Expected net pay is the estimate before payments.

Earlier agreements use the first scheduled payday on or after the final earning day. Daily pay is due the same day. A week ending Sunday can be due the following Monday. Clamp a numbered payday to the last day in a shorter month. Gross due is a per-period figure before deductions, approval and payments.

Owner approval makes the deductions for that payday permanent. Previewing earnings or closing an elapsed period leaves the recovery records unchanged. Record each recovery and audit event in the approval transaction. Preserve completed recoveries and handle later corrections with linked adjustments.

| Status           | Rule                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------- |
| In progress      | Preview live accrual. Early payments require approval of the accrued amount.                      |
| Pending approval | Close periods automatically. Continue accrual in the next period even if earlier balances remain. |
| Approved         | The Super Admin has reviewed and confirmed the payable amounts.                                   |
| Partially paid   | A payment has settled part of the approved balance.                                               |
| Paid             | All amounts due are settled. Preserve the original statement.                                     |

Track overdue balances, acknowledgement and disputes independently. Apply payments to the oldest approved outstanding earnings first. Subtract early payments during final settlement. Never pay more than the approved outstanding amount.

- Record Cash, Mobile Money or Bank Transfer with worker, amount, payment date, optional reference and notes, administrator and timestamp. Prefill the balance and allow a smaller payment. Review and confirm single or bulk entries. Keep a separate record per worker.
- Reduce the balance on recording. Staff can mark **Received** or **Disputed** from **Awaiting confirmation**. Require a dispute reason. A dispute alone never reopens the balance.
- The owner can confirm with an explanation, correct, void or replace a payment. Keep originals, require reasons and notify the worker of the resolution. Reverse the financial effect only once.
- Recalculate unsettled earnings on relevant changes. After settlement, put linked differences in the next open period and preserve the original payslip. Include both increases and decreases.

## Screens and outputs

| Surface                             | Required content                                                                                                                                                                                                    |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Payroll                             | Overview, Staff compensation, Payroll periods, Payments, Bonuses, Advances, Disputes, Payslips and Payroll settings                                                                                                 |
| Owner dashboard                     | Accrued salaries, commissions, bonuses, gross and net earnings, deductions, outstanding advances, paid and outstanding totals, upcoming paydays, approvals and disputes                                             |
| Staff profile                       | Owner-only agreement and rate history, earnings, adjustments, bonuses, deductions, advances, payments, acknowledgements, balances and dispute resolutions                                                           |
| Payroll list                        | Filter by staff, branch, dates, agreement and payment status. Review earnings and launch individual and bulk actions.                                                                                               |
| My Earnings                         | Current terms, earnings by period, transaction and branch, salary accrual, recovery detail, balances, payments, disputes and payslips. Support daily, weekly, monthly and custom filters.                           |
| Personal dashboard and Transactions | Live earnings summary with a breakdown link. Show the applicable rate and commission on each sale only to the owner and provider.                                                                                   |
| Notification bell                   | Unread count and history. Notify workers of changes to terms, payments, deductions, bonuses, adjustments and dispute outcomes. Notify the owner of missing setup, overdue balances, pending approvals and disputes. |
| Print and PDF                       | Branded personal payslip with staff name and ID, period, terms, revenue, itemized earnings and recoveries, net, paid, balance and status. Owner can also export a monthly summary.                                  |
| Excel                               | Owner-only staff earnings, commission breakdowns, payment history and outstanding balances                                                                                                                          |

## Business performance

Allocate remaining salary pesewas to the largest fractional shares first. Break ties by ascending branch code. For a GHS 1,000 equal split, branch A receives GHS 333.34 and branches B and C each receive GHS 333.33.

Keep operational profit unchanged. Calculate the owner's **profit after payroll** as operational profit less earned salaries, commissions and bonuses, plus retained deductions actually recovered. Divide by approved revenue for the margin and show a dash at zero revenue. Keep payments, advance principal and repayments out of this calculation. Warn about possible duplicate payroll entries in Expenses.

Attribute commission to the service branch. Split salary evenly by default or use owner-defined shares totaling 100%. Allocate bonuses and retained deductions in proportion to branch commissions for the applicable period. Show any amount without an allocation basis separately at the consolidated level until it can be allocated. Reconcile branch figures and unallocated amounts to the business total. Support historical comparisons. A worker has one combined balance across branches.

## Boundaries

Record payments made outside the app. Automatic transfers, payment integrations, statutory calculations including PAYE and SSNIT, automatic absence deductions, interest and external notifications are outside this release.

## Approved time off

The Super Admin sets daily leave rates in Payroll settings. Initial rates are GHS 80 for Entry Level, GHS 100 for Middle Level and GHS 120 for Branch Manager. Pay each approved calendar day, including weekends, on the worker's commission schedule. Exclude approved off days. Fixed salary continues on both kinds of time off without extra leave pay. Approved time off creates no lateness or absence charge. Existing unrelated deductions continue through normal payroll.

The rate table is fixed at approval. The level effective on each day determines which rate applies. Future days accrue as they arrive. Include leave pay separately in earnings, payroll totals, profit after payroll, payslips and exports.
