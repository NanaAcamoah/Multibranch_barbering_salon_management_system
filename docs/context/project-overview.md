# Multi-Branch Barbering Management System

Business requirements reference. See [architecture.md](architecture.md) for technical design.

## 1. Project overview

A centralized, full-stack web application for a single barbering business operating multiple branches. The system manages branches, workers, barber profiles, haircut transactions, attendance, revenue, operational expenses and reporting. The business owner has centralized oversight, and barbers rotate between branches using a single profile and assignments to each branch they cover.

## 2. Objectives

- Centralize branch and workforce management.
- Provide secure authentication and role-based and branch-based authorization.
- Support enrollment of workers, including barbers, by the Super Admin.
- Allow the Super Admin to record a monetary deduction for an individual worker with a required reason and an audit trail, and allow workers to view their own deductions.
- Let the Super Admin configure compensation per worker and let staff verify their own earnings, deductions, payslips and recorded payments.
- Record itemized POS sales using catalogue prices for the active branch.
- Automatically calculate haircut volumes and gross revenue by barber, branch and reporting period.
- Track operational expenses and operational profit or loss.
- Preserve historical records and provide auditable administrative and financial operations.
- Deliver a responsive, maintainable application for desktop, tablet and mobile.

## 3. Scope

### MVP

Project setup and GitHub repository, authentication, authorization, branch creation and switching, worker and barber enrollment by the Super Admin, barber profiles and multi-branch assignments, POS sales, service management and attendance, daily and weekly aggregation, monthly and custom-period reporting, revenue, expenses, staff deduction records, operational profit, dashboards and audit logging.

### Approved extension

[Staff compensation and payroll](payroll.md) covers salaries, commissions, hybrid pay, deductions, bonuses, advances, payment records, private earnings, in-app notifications and owner reporting. The [implementation plan](../../plan/feature-payroll-1.md) tracks delivery separately from the original MVP.

### Out of scope

Multiple independent businesses, customer management, appointments, inventory, payment processing, customer outstanding balances, loyalty programs, automatic staff transfers, statutory payroll calculations and full accounting or tax management.

## 4. Roles and permissions

- **SUPER_ADMIN:** The business owner. Manages all branches, enrolls workers including barbers, assigns roles, manages branch assignments and account status, manages services and records sales, manages expenses, records staff deductions with reasons and accesses consolidated reports and audit logs.
- **MANAGER:** Operates within assigned branches. Records sales, optionally provides barber services, manages branch expenses and views branch reports. Cannot enroll workers, create branches, assign roles or change worker branch assignments.
- **BARBER:** Can hold active assignments at multiple branches and switch between them as they rotate. Views own transaction history, performance across branches and deductions, and updates permitted profile information.
- **CASHIER:** Records sales, views permitted transaction history and operational summaries, and records expenses at the assigned branch. Can see today’s branch expenses and correct their own entries today. Cannot void sales or expenses, view expense totals or access confidential profit reports.

| Permission                                 | Owner         | Manager                              | Barber              | Cashier                 |
| ------------------------------------------ | ------------- | ------------------------------------ | ------------------- | ----------------------- |
| Manage branches                            | All           | No                                   | No                  | No                      |
| Switch branches                            | All           | Assigned                             | Assigned            | No                      |
| Directly enroll workers and barbers        | Yes           | No                                   | No                  | No                      |
| Assign roles and manage branch assignments | Yes           | No                                   | No                  | No                      |
| Manage service catalogue                   | All           | No                                   | No                  | No                      |
| Record a sale                              | Active branch | Active, assigned branch              | No                  | Active, assigned branch |
| Void sales                                 | All           | Assigned, today, except own services | No                  | No                      |
| View sales                                 | All           | Assigned                             | Own across branches | Assigned, today         |
| Manage expenses                            | All           | Assigned                             | No                  | Today, own corrections  |
| Record manual deductions                   | Yes           | No                                   | No                  | No                      |
| View manual deductions                     | All           | Own                                  | Own                 | Own                     |
| View automatic lateness deductions         | All           | Own                                  | Own                 | Own                     |
| Configure and administer payroll           | All           | No                                   | No                  | No                      |
| View earnings and payments                 | All           | Own                                  | Own                 | Own                     |
| Acknowledge or dispute payments            | No            | Own                                  | Own                 | Own                     |
| Resolve payment disputes                   | Yes           | No                                   | No                  | No                      |
| View profit after payroll                  | All           | No                                   | No                  | No                      |
| View branch financial reports              | All           | Assigned                             | No                  | No                      |
| View consolidated reports                  | Yes           | No                                   | No                  | No                      |
| Manage settings                            | Yes           | No                                   | No                  | No                      |

Enforce account, role, branch and attendance rules on the server.

## 5. Functional requirements

### 5.1 Project setup

Initialize the application and create a GitHub repository. Technical setup is documented in `architecture.md`.

### 5.2 Authentication and authorization

Support email signup, sign-in, sign-out, email verification, password recovery and session management. Verify account status, role, branch membership and action permissions for every protected server operation. Initialize the single Super Admin using a controlled process with a verified Clerk identity. Other email signups remain pending and see instructions to contact the Super Admin for worker credentials.

### 5.3 Branch management and switching

Store a unique branch ID, name, unique code, location, contact number, optional description, status and timestamps. The Super Admin can create, edit, activate and deactivate branches. Inactive branches cannot accept new normal operational records, but their history remains available.

The owner can select any branch or All branches. Managers and barbers switch among active assignments. Cashiers operate at their current branch. Recording requires a specific active branch. Personal service history includes previous branches. Historical reports include inactive branches where authorized.

### 5.4 Worker enrollment

Only the Super Admin can enroll a worker. The Super Admin enters the worker's full name and phone number, selects their role and sets their initial branch assignments. The profile picture can be added during enrollment or later. The confirmation shows a Staff ID such as `EHS-IT-45` for Ibrahim Tetteh. It combines the studio prefix, initials at enrollment and a random number from 10 to 99. The complete ID must be unique. Different initials can share the same number. The ID stays with the worker across branches and name changes. Managers and barbers may have more than one current branch assignment. Cashiers can rotate by ending their current assignment and starting another. The Super Admin gives the worker their ID and an activation code. The worker uses the code to set a password before accessing protected features.

The Super Admin can view and edit workers from the directory. Deleting a worker permanently removes their local account, profile and branch assignments. The audit log retains the deletion event. A worker referenced by other records cannot be deleted while those references exist.

The Super Admin can deactivate a staff member to block access to protected features, end all current branch assignments and remove the person from active staff lists. Deactivation preserves the profile, Staff ID, attendance, sales, expenses, deductions and audit history.

The Super Admin can add a guarantor during enrollment or later from Edit worker. A guarantor requires a full name and phone number. The Super Admin can view both on the worker profile and clear both to remove the contact.

The Super Admin can optionally record one bank account per staff member across all branches. A bank name, account holder’s name and account number are required together. The bank branch is optional. The profile shows only the final four digits of the account number. The Super Admin can replace the details or confirm removal. Recording these details does not verify the account or initiate payments.

Account statuses are `PENDING`, `ACTIVE`, `REJECTED`, `SUSPENDED` and `INACTIVE`. Record which Super Admin enrolled the worker and when. Save the enrollment and initial assignments together.

### 5.5 Barber profiles and branch rotation

Maintain a unique barber profile linked to an approved user, with contact details, optional photograph, employment start date, status and assignment history. The Super Admin manages profiles. Managers can view profiles of barbers assigned to their branches, including barbers who also cover other locations.

The Super Admin adds or ends assignments independently and retains their history. Managers and barbers may hold overlapping assignments at different branches. The Super Admin can select **Also works as a barber** for a manager. Disabling it preserves the barber profile. The directory follows assignments. POS availability follows assignments until a confirmed visit determines the service branch for the day.

### 5.6 Service catalogue and POS

The Super Admin manages categories, services, descriptions, optional images, activation, standard prices, branch availability and price overrides. The Super Admin can permanently delete a service or a category and all its services across branches. Past sales retain the original items and prices. Services default to available at all branches. Operators use the applicable positive catalogue price. Discounts, free services, manual price entry, receipts and ordinary backdating are excluded.

Managers and cashiers can open the POS and record sales at a currently assigned active branch regardless of their own clock-in status. The Super Admin can record at any active branch and cannot provide barber services. Staff attendance and lateness deductions remain separate from POS access.

Select one active barber or opted-in manager. Until today's arrival is confirmed, each current assignment allows sales for that worker, including while a missed check-in awaits review. A confirmed visit limits sales to the clock-in branch, including for visitors, until Ghana midnight. Recording a sale leaves attendance and deductions unchanged. Managers can record their own services when authorized to operate the POS.

### 5.7 Sale confirmation and corrections

Confirm one or more services and positive whole quantities before saving. Choose Cash or Mobile Money for the whole sale. Show the selected branch’s daily approved total by payment method, with older sales grouped under Not recorded when necessary. Automatically approve each sale. Store its unique reference, operator, barber, branch, payment method, server time and original service names, quantities and prices. Retain referenced workers. Prevent duplicate submissions.

The Super Admin can void any sale. Managers can void same-day sales in an authorized branch except those they performed. Require confirmation, reason and audit history. Preserve voided records and exclude them from totals. A Super Admin can correct an existing sale on a later date through a linked void and replacement at the original service time.

### 5.8 Automated aggregation

Count each approved sale as one customer served, regardless of how many services it includes. Sum service quantities separately. Show today's branch totals at the POS and use the same counts in dashboard and personal reports. Refresh statistics on sales and voids across authorized devices. Use GHS, service dates in Africa/Accra and Monday-start weeks. Roll over at midnight without a manual closing step. Support today, yesterday, current and previous weeks and months, this year and custom dates within role limits.

### 5.9 Revenue management

Gross revenue is the sum of approved, non-voided haircut amounts for the selected period and authorized scope. Provide revenue by barber, branch, day, week, month, year and custom period. Individual barber revenue represents service revenue generated, not wages or commission. Because payment settlement is not tracked, revenue is recorded service value, not verified cash collected.

### 5.10 Operational expenses

Expenses belong to a selected active branch. Require a title of up to 100 characters and a positive GHS amount. The server assigns the Ghana business date at save time for all roles. Corrections keep the original expense date. Allow an optional description of up to 500 characters and an optional receipt reference. Suggest up to five distinct matching titles from valid expenses in the current branch and authorized date scope. Match without regard to case.

The owner and assigned managers can correct and void expenses, including those from previous days. Cashiers can record and view today’s branch expenses and only correct entries they recorded today. Preserve original records and audit corrections and voids. Search titles and descriptions, including cancelled entries. The owner and managers can filter by date and see totals and counts across all matching pages, excluding voided and superseded records. Record staff payments in Payroll and warn about potential duplicates in Expenses.

### 5.11 Operational profit and loss

`Operational profit = approved gross haircut revenue - valid recorded operational expenses`

`Operational margin (%) = operational profit / gross revenue * 100`, when revenue is nonzero; otherwise display not applicable.

Provide branch and consolidated summaries by reporting period. These are operational estimates based on recorded amounts, not complete accounting statements or verified cash balances.

### 5.12 Staff deductions

Barbers, branch managers and cashiers start at 8:00 a.m. Ghana time at every branch. Automatically record GHS 0.50 (50 pesewas) for each completed minute late, without a separate deduction approval. An arrival at 8:00:59 incurs no charge, 8:01 incurs GHS 0.50 and 8:10 incurs GHS 5.00. Managers who also work as barbers receive one deduction per late arrival.

Use the confirmed arrival time, including the actual arrival time on an approved missed check-in. An early or on-time arrival incurs no deduction. Pending or rejected requests incur no deduction. Count each confirmed arrival only once.

Only the Super Admin can record a manual deduction for an active barber, branch manager or cashier. Manual entries take effect on the current Ghana business date. Each record must include a positive monetary amount, a required nonblank reason, the effective date and the creation timestamp. Record the Super Admin for manual deductions and the source attendance record for automatic deductions. Preserve the original record and audit any correction or void.

Workers can view their own deductions, including the amount, reason and effective date. Deductions leave haircut counts, gross service revenue, operational expenses and operational profit unchanged. Payroll applies valid deductions once and tracks the amounts recovered separately.

### 5.13 Staff attendance

Staff can clock in from a phone at any active branch, regardless of their assignments or selected branch. The server records the arrival at the nearest saved shop location within 10 metres, including the boundary, using server time and the Ghana business date. The phone’s estimated accuracy does not determine eligibility. Staff coordinates are used for the check and discarded afterward. Clocking in leaves branch permissions and assignments unchanged.

Staff can see recent arrivals or request a missed check-in with the actual arrival time and a reason for a branch where they were assigned at that time. Each worker has one recorded arrival or pending request per business day.

Staff clock in once per Ghana day. A confirmed attendance record ends automatically at the next midnight. Staff can clock in again on the next eligible day. Pending missed check-ins block another arrival for that date until review. Rejected arrivals can be resubmitted.

The Super Admin can review attendance corrections for all branches, and managers can review corrections for their currently assigned branches. A manager’s own correction requires a different reviewer. Review decisions are audited. Staff lateness deductions are in scope under section 5.12.

Staff request leave or off days in Attendance. The Super Admin alone approves or rejects requests and can record approved time off directly. Notify the owner on submission and the worker on a decision. Approved days suppress clock-in, lateness and POS provider selection across branches. Normal eligibility resumes the following Ghana day. Off days earn no leave pay. See the [payroll rules](payroll.md#approved-time-off) for leave rates and fixed salaries.

Each worker has 21 leave days per Ghana calendar year across all branches. Approved leave counts immediately, including future dates and weekends. Exclude approved off days, pending requests and rejected requests. Split leave at 1 January and never carry unused days forward. Check the available days for each affected year on submission, approval and editing.

The Super Admin can edit dates and reasons for pending and approved leave. Keep the original worker, approval status and any approved pay rates. Past days and leave already included in a payment are protected. Check for conflicts again, record the previous and new details and notify the worker.

### 5.14 Staff compensation and payroll

New and revised salary and commission agreements pay at month-end. Staff see their own daily and weekly commission and estimated monthly pay on the Dashboard. The Super Admin sees monthly estimates by worker and can review individual schedules, remaining debt and opening balances on each Staff profile. Staff open **My Earnings** for their own current terms, salary accrual, commission by transaction and branch, deductions and recovery details across all branches.

The Super Admin assigns a staff level to service providers, sets individual fixed salaries for cashiers and non-serving managers, and approves accrued earnings before recording payments. Payroll settings control the three personal commission rates and monthly probationary salary for new assignments. Workers see their own earnings and can acknowledge or dispute recorded payments. The [approved rules](payroll.md) define calculations, effective dates, historical adjustments and profit after payroll.

## 6. Dashboards and reporting

Only the Super Admin sees profit and margin after payroll in **Business performance**. The report subtracts earned pay from operational profit and adds back retained deductions recovered through payroll. Branch and historical comparisons use the same calculation.

| Role        | Dashboard                                                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Super Admin | All branches, workers, pending activations, active barbers, sales, services, voids, revenue by barber, expenses and profit      |
| Manager     | Assigned branch statistics, active barbers, sales, services, voids, revenue by barber, expenses and own performance if a barber |
| Barber      | Own transactions, services, revenue generated, popular services, trends, branches, attendance and deductions                    |
| Cashier     | Assigned branch, active barbers, transaction entry and permitted daily operational summaries                                    |

Reports: daily, weekly, monthly, yearly and custom-period haircut reports; barber and branch performance; revenue; expenses; operational profit/loss; workforce; audit history. Provide authorized filters, sorting and pagination. CSV, Excel and PDF exports are optional enhancements, not mandatory MVP requirements.

Payroll adds an owner overview and a private My Earnings view for compensated staff. The owner can export payroll summaries and breakdowns. Staff can download their own payslips. These payroll exports are required independently of the optional operational report exports.

## 7. Audit logging and security

Audit worker enrollment and code issuance, role changes, branch changes, assignment additions and endings, account status changes, catalogue changes, sale creation, corrections and voids, expense changes, staff deduction creation/corrections/voids and settings changes. Record actor, action, entity, branch where applicable, timestamp and relevant previous/new values. Ordinary users cannot edit audit logs.

Enforce role and branch restrictions for every operation, protect personal and financial information, prevent duplicate submissions and preserve historical records. Technical security controls are documented in `architecture.md`.

## 8. Non-functional requirements

Responsive and accessible interfaces; efficient data retrieval and pagination; reliable financial calculations; modular maintainable code; secure personal and financial data; clear loading, empty and error states; appropriate database backup and recovery; automated testing of critical workflows.

## 9. Implementation roadmap

1. Initialize the project and GitHub repository.
2. Implement user synchronization, owner bootstrap, account status and authorization.
3. Build branches, worker enrollment and activation, worker profiles, branch rotation and staff branch switching.
4. Implement the [Phase 4 POS plan](../../plan/feature-pos-1.md), including catalogue management, sales, corrections and reporting.
5. Implement expenses, staff deduction recording, revenue and operational profit calculations.
6. Build role-specific dashboards and reports.
7. Implement audit logging throughout the workflows and complete security and automated testing.
8. Prepare production release and verify critical workflows.

## 10. MVP acceptance criteria

- Workers can access protected business features after the Super Admin enrolls them and they activate their accounts.
- The Super Admin can directly enroll a worker using their full name, phone number, role and initial branches, with the option to add a profile picture. Enrollment is recorded in the audit history. Each worker receives a unique ID number that remains the same when assignments change. Protected access requires a verified sign-in identity.
- Only the Super Admin can enroll workers and issue activation codes. A manager cannot access an unauthorized branch.
- A confirmed arrival by a barber, manager or cashier at 8:01 a.m. Ghana time creates exactly one GHS 0.50 deduction. An approved missed check-in uses the actual arrival time.
- The Super Admin can record a manual deduction with a positive amount and nonblank reason for any active worker. Other roles cannot record manual deductions, and authorized corrections or voids preserve an audit trail.
- A worker can view the amount, reason and effective date of their own deductions and is denied access to another worker's deductions.
- Recording a staff deduction leaves haircut counts, gross service revenue, expense reports and profit/loss reports unchanged for both branch and consolidated views.
- Assigned barbers can receive sales before a confirmed clock-in. A later confirmed arrival uses the normal lateness rules once. A visiting barber appears only at the confirmed clock-in branch until Ghana midnight. Managers appear as providers only when enabled.
- An unassigned visit grants no POS operator access. A barber cannot operate the POS.
- One confirmed sale counts once, including on retry. Count each service quantity at its original branch price using exact arithmetic.
- Ending an assignment preserves history and removes operator access at that branch.
- Voids and linked replacements update the original service period exactly once. Managers cannot void their own services.
- Branch and consolidated revenue, expenses and operational profit reconcile with underlying records.
- Cashiers can record expenses and correct their own entries today at their assigned active branch. They cannot access historical expenses, void expenses or sales, or view expense totals or restricted financial reports.
- Unauthorized direct requests fail even when UI restrictions are bypassed.
- Administrative and financial corrections are auditable.

## 11. Future enhancements

Customer profiles, appointments, inventory, payment integration, shift scheduling and attendance reporting enhancements, external notifications, loyalty programs, receipts, automated summaries, PWA support and potentially multi-business support.

## 12. Decisions and assumptions to verify

The confirmed [Phase 4 POS decisions](../../plan/feature-pos-1.md) cover catalogue pricing, attendance, operator permissions, automatic approval, corrections and live reporting. The [payroll extension](payroll.md) preserves the operational profit calculation and adds a separate owner-only result after payroll.

Directly enrolled staff use their Staff ID and password. The Super Admin hands the worker a one-time code for first-time setup or password recovery.

Optional reporting exports and expense receipt attachments remain outside the required MVP.

This document is a requirements reference, not evidence that the application or GitHub repository has already been implemented.
