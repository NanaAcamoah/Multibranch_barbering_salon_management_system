# Multi-Branch Barbering Management System

Business requirements reference. See [architecture.md](architecture.md) for technical design.

## 1. Project overview

A centralized, full-stack web application for a single barbering business operating multiple branches. The system manages branches, workers, barber profiles, haircut transactions, approvals, revenue, operational expenses and reporting. The business owner has centralized oversight, and barbers rotate between branches using a single profile and assignments to each branch they cover.

## 2. Objectives

- Centralize branch and workforce management.
- Provide secure authentication and role-based and branch-based authorization.
- Support enrollment of workers, including barbers, by the Super Admin.
- Allow the Super Admin to record a monetary deduction for an individual barber with a required reason and an audit trail, and allow barbers to view their own deductions.
- Record individual haircuts with custom service amounts and an approval workflow.
- Automatically calculate haircut volumes and gross revenue by barber, branch and reporting period.
- Track operational expenses and operational profit or loss.
- Preserve historical records and provide auditable administrative and financial operations.
- Deliver a responsive, maintainable application for desktop, tablet and mobile.

## 3. Scope

### MVP

Project setup and GitHub repository, authentication, authorization, branch creation and switching, worker and barber enrollment by the Super Admin, barber profiles and multi-branch assignments, haircut recording and approval, daily and weekly aggregation, monthly and custom-period reporting, revenue, expenses, barber deduction records, operational profit, dashboards and audit logging.

### Out of scope

Multiple independent businesses, barber compensation and payroll, commissions, customer management, appointments, inventory, payment methods, payment processing, outstanding balances, loyalty programs and full accounting or tax management.

## 4. Roles and permissions

- **SUPER_ADMIN:** The business owner. Manages all branches, enrolls workers including barbers, assigns roles, manages branch assignments and account status, records and approves haircuts, manages expenses, records barber deductions with reasons and accesses consolidated reports and audit logs.
- **MANAGER:** Operates within assigned branches. Records haircuts for barbers, approves or rejects pending transactions, manages branch expenses and views branch reports. Cannot enroll workers, create branches, assign roles or change worker branch assignments.
- **BARBER:** Can hold active assignments at multiple branches and switch between them as they rotate. Records own haircuts at the branch where the service took place, views own transaction history, performance across branches and deductions, and updates permitted profile information.
- **CASHIER:** Combined receptionist/cashier role. Records haircuts for active barbers in the assigned branch and views permitted transaction history and operational summaries. Cannot approve transactions or access confidential profit reports.

| Permission                                 | Owner | Manager  | Barber                   | Cashier  |
| ------------------------------------------ | ----- | -------- | ------------------------ | -------- |
| Manage branches                            | All   | No       | No                       | No       |
| Switch branches                            | All   | Assigned | Assigned                 | No       |
| Directly enroll workers and barbers        | Yes   | No       | No                       | No       |
| Assign roles and manage branch assignments | Yes   | No       | No                       | No       |
| Record haircuts                            | All   | Assigned | Own at assigned branches | Assigned |
| Approve/reject haircuts                    | All   | Assigned | No                       | No       |
| Void approved haircuts                     | All   | Assigned | No                       | No       |
| View haircut records                       | All   | Assigned | Own across branches      | Assigned |
| Manage expenses                            | All   | Assigned | No                       | No       |
| Record barber deductions                   | Yes   | No       | No                       | No       |
| View barber deductions                     | All   | No       | Own                      | No       |
| View branch financial reports              | All   | Assigned | No                       | No       |
| View consolidated reports                  | Yes   | No       | No                       | No       |
| Manage settings                            | Yes   | No       | No                       | No       |

All permissions are enforced on the server. Manager and cashier permissions beyond the confirmed requirements are proposed defaults.

## 5. Functional requirements

### 5.1 Project setup

Initialize the application and create a GitHub repository. Technical setup is documented in `architecture.md`.

### 5.2 Authentication and authorization

Support email signup, sign-in, sign-out, email verification, password recovery and session management. Verify account status, role, branch membership and action permissions for every protected server operation. Initialize the single Super Admin using a controlled process with a verified Clerk identity. Other email signups remain pending and see instructions to contact the Super Admin for worker credentials.

### 5.3 Branch management and switching

Store a unique branch ID, name, unique code, location, contact number, optional description, status and timestamps. The Super Admin can create, edit, activate and deactivate branches. Inactive branches cannot accept new normal operational records, but their history remains available.

The owner can select any branch or All Branches. Managers and barbers can switch between their assigned active branches. Cashiers operate within their current branch. For a barber, the selected branch is the context for recording a haircut. Their own history and performance can be viewed across branches or filtered by branch. Switching updates the screens available to each role. Historical reports must include inactive branches when authorized.

### 5.4 Worker enrollment

Only the Super Admin can enroll a worker. The Super Admin enters the worker's full name and phone number, selects their role and sets their initial branch assignments. The profile picture can be added during enrollment or later. The confirmation shows a worker ID such as `EHS-IT-01` for Ibrahim Tetteh. It combines the studio prefix, initials at enrollment and a unique number starting at 01. The ID stays with the worker across branches and name changes. Managers and barbers may have more than one current branch assignment. Cashiers can rotate by ending their current assignment and starting another. The Super Admin gives the worker their ID and an activation code. The worker uses the code to set a password before accessing protected features.

The Super Admin can view and edit workers from the directory. Deleting a worker permanently removes their local account, profile and branch assignments. The audit log retains the deletion event. A worker referenced by other records cannot be deleted while those references exist.

The Super Admin can add a guarantor during enrollment or later from Edit worker. A guarantor requires a full name and phone number. The Super Admin can view both on the worker profile and clear both to remove the contact.

Account statuses are `PENDING`, `ACTIVE`, `REJECTED`, `SUSPENDED` and `INACTIVE`. Record which Super Admin enrolled the worker and when. Save the enrollment and initial assignments together.

### 5.5 Barber profiles and branch rotation

Maintain a unique barber profile linked to an approved user, with contact details, optional photograph, employment start date, status and assignment history. The Super Admin manages profiles. Managers can view profiles of barbers assigned to their branches, including barbers who also cover other locations.

The Super Admin can add or end each barber's branch assignment independently. Assignment periods can overlap across different branches. Keep a history for each branch with effective start and end times, the responsible administrator and an optional reason. Active assignments determine the branches a barber can work in through the system. Each haircut records the branch where it happened. Pending transactions stay in that branch's approval queue after an assignment ends, and historical transactions retain their original branch.

### 5.6 Haircut transactions

Record one transaction per haircut service. Barbers record their own services; managers, cashiers and the owner can record services for authorized barbers. Each transaction includes:

- Unique transaction ID, barber ID and ID of the branch where the service took place.
- Service description and custom amount greater than zero.
- Service date/time and recording user.
- Approval status, reviewer and review timestamp.
- Rejection or void reason where applicable, optional notes and creation/update timestamps.

There is no mandatory fixed haircut price. Record the amount only; do not implement payment method or settlement tracking. Require an assignment to the service branch that covers the service time and verify that the recording user has current permission to record in that branch.

### 5.7 Transaction approval

| Recorded by | Initial status | Review required                         |
| ----------- | -------------- | --------------------------------------- |
| Barber      | PENDING        | Yes                                     |
| Cashier     | PENDING        | Yes (proposed default)                  |
| Manager     | APPROVED       | No additional review (proposed default) |
| Super Admin | APPROVED       | No additional review (proposed default) |

Managers review pending transactions belonging to their authorized branches; the owner may review all branches. Barbers and cashiers cannot approve transactions. Rejections require a reason. Approved transactions alone contribute to official haircut counts and gross revenue.

```mermaid
flowchart TD
    A[Barber or cashier records haircut] --> P[Pending]
    P --> R{Authorized manager or owner review}
    R -->|Approve| V[Approved]
    R -->|Reject| X[Rejected]
    M[Manager or owner records haircut] --> V
    V --> T[Included in official reports]
    V -->|Authorized void with reason| Z[Voided]
```

Statuses: `PENDING`, `APPROVED`, `REJECTED`, `VOIDED`. Review operations must prevent duplicate approvals. Proposed correction policy: rejected entries can be corrected and resubmitted with an audit trail; approved entries are corrected through audited void-and-replacement rather than silent edits. Preserve original records and prevent duplicate submissions.

### 5.8 Automated haircut aggregation

Calculate approved haircut counts directly from transactions. Provide daily counts per barber, branch and entire business; weekly rollups with daily breakdowns; monthly, yearly and custom date range summaries; and average revenue per haircut. Attribute each haircut to its recorded branch and include it in the barber's totals across the branches the viewer is authorized to see. Pending, rejected and voided transactions are excluded from official totals and displayed separately where useful.

Use the service date, not the approval date, for reporting. Late approvals and voids update the relevant historical reporting period. Proposed defaults: Africa/Accra timezone, Monday-to-Sunday reporting week and Ghana cedi (GHS).

### 5.9 Revenue management

Gross revenue is the sum of approved, non-voided haircut amounts for the selected period and authorized scope. Provide revenue by barber, branch, day, week, month, year and custom period. Individual barber revenue represents service revenue generated, not wages or commission. Because payment settlement is not tracked, revenue is recorded service value, not verified cash collected.

### 5.10 Operational expenses

Authorized managers and the owner can record branch expenses. Store expense ID, branch, category, description, positive amount, expense date, recording user, optional receipt reference and timestamps. Categories may include rent, utilities, supplies, equipment, maintenance, cleaning, transport and marketing. Payroll calculations are excluded; recording an externally determined wage expense is optional. Filter by branch, date and category. Audit corrections and voids; exclude voided expenses from reports. Receipt uploads are optional and require a storage solution if implemented.

### 5.11 Operational profit and loss

`Operational profit = approved gross haircut revenue - valid recorded operational expenses`

`Operational margin (%) = operational profit / gross revenue * 100`, when revenue is nonzero; otherwise display not applicable.

Provide branch and consolidated summaries by reporting period. These are operational estimates based on recorded amounts, not complete accounting statements or verified cash balances.

### 5.12 Barber deductions

Only the Super Admin can record a deduction against an individual barber profile. Each record must include a positive monetary amount, a required nonblank reason, the effective date, the Super Admin who recorded it and the creation timestamp. Preserve the original record and audit any correction or void.

Barbers can view their own deductions, including the amount, reason and effective date. Deduction records are in MVP scope. Payroll and commission calculations remain out of scope. Haircut counts, gross service revenue, operational expenses and profit or loss are calculated independently of deductions.

### 5.13 Staff attendance

Staff can clock in from a phone at any active branch, regardless of their assignments or selected branch. The server records the arrival at the nearest saved shop location within 5 metres, including the boundary, using server time and the Ghana business date. The phone’s estimated accuracy does not determine eligibility. Staff coordinates are used for the check and discarded afterward. Clocking in leaves branch permissions and assignments unchanged.

Staff can see recent arrivals or request a missed check-in with the actual arrival time and a reason for a branch where they were assigned at that time. Each worker has one recorded arrival or pending request per business day.

After a confirmed check-in, staff can clock out on the same Ghana business day within 5 metres of the original active branch. A missed clock-out request uses the arrival date and requires a departure time and a reason. A pending request blocks another submission. Staff can resubmit after rejection. Personal and daily attendance show the time worked once a departure is recorded or approved.

The Super Admin can review all branches, and managers can review their currently assigned branches. A manager’s own request requires a different reviewer. Review decisions are audited. Shift scheduling, lateness and absences are future enhancements.

## 6. Dashboards and reporting

| Role        | Dashboard                                                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Super Admin | All branches, active workers, pending activations and transactions, haircut counts, revenue, expenses, profit and branch/barber comparisons |
| Manager     | Authorized branch workers, pending approvals, haircut volumes, revenue, expenses and performance                                            |
| Barber      | Assigned branches, selected branch for recording, own haircut history and performance across branches, branch filters and own deductions    |
| Cashier     | Assigned branch, active barbers, transaction entry and permitted daily operational summaries                                                |

Reports: daily, weekly, monthly, yearly and custom-period haircut reports; barber and branch performance; revenue; expenses; operational profit/loss; workforce; audit history. Provide authorized filters, sorting and pagination. CSV, Excel and PDF exports are optional enhancements, not mandatory MVP requirements.

## 7. Audit logging and security

Audit worker enrollment and code issuance, role changes, branch changes, assignment additions and endings, account status changes, haircut creation/review/corrections/voids, expense changes, barber deduction creation/corrections/voids and settings changes. Record actor, action, entity, branch where applicable, timestamp and relevant previous/new values. Ordinary users cannot edit audit logs.

Enforce role and branch restrictions for every operation, protect personal and financial information, prevent duplicate submissions and preserve historical records. Technical security controls are documented in `architecture.md`.

## 8. Non-functional requirements

Responsive and accessible interfaces; efficient data retrieval and pagination; reliable financial calculations; modular maintainable code; secure personal and financial data; clear loading, empty and error states; appropriate database backup and recovery; automated testing of critical workflows.

## 9. Implementation roadmap

1. Initialize the project and GitHub repository.
2. Implement user synchronization, owner bootstrap, account status and authorization.
3. Build branches, worker enrollment and activation, worker profiles, branch rotation and staff branch switching.
4. Implement haircut recording, approval queues, correction rules and aggregation.
5. Implement expenses, barber deduction recording, revenue and operational profit calculations.
6. Build role-specific dashboards and reports.
7. Implement audit logging throughout the workflows and complete security and automated testing.
8. Prepare production release and verify critical workflows.

## 10. MVP acceptance criteria

- Workers can access protected business features after the Super Admin enrolls them and they activate their accounts.
- The Super Admin can directly enroll a worker using their full name, phone number, role and initial branches, with the option to add a profile picture. Enrollment is recorded in the audit history. Each worker receives a unique ID number that remains the same when assignments change. Protected access requires a verified sign-in identity.
- Only the Super Admin can enroll workers and issue activation codes. A manager cannot access an unauthorized branch.
- The Super Admin can record a deduction with a positive amount and nonblank reason against an individual barber. Other roles cannot record deductions, and authorized corrections or voids preserve an audit trail.
- A barber can view the amount, reason and effective date of their own deductions and is denied access to another barber's deductions.
- Recording a barber deduction leaves haircut counts, gross service revenue, expense reports and profit/loss reports unchanged for both branch and consolidated views.
- A barber can hold assignments to multiple branches at once, switch between them and record their own haircuts under the correct service branch.
- Recording is rejected when the recorder lacks permission in the service branch or when the barber's assignment there does not cover the service time.
- Ending one assignment removes that branch from the barber's available recording context and preserves access to their own history. Other active assignments remain available, and pending approvals stay with the original branch.
- A barber's approved services across multiple branches count once each in the barber's authorized totals and under the correct branch in branch reports.
- Barbers cannot record transactions for other barbers or approve their own records.
- Pending, rejected and voided haircuts do not affect official totals.
- Approving a haircut updates the correct service-date totals exactly once.
- Custom haircut prices are supported and monetary calculations are exact.
- Branch and consolidated revenue, expenses and operational profit reconcile with underlying records.
- Cashiers cannot approve transactions or view restricted financial reports.
- Unauthorized direct requests fail even when UI restrictions are bypassed.
- Administrative and financial corrections are auditable.

## 11. Future enhancements

Payroll and commission management, customer profiles, appointments, inventory, payment integration, shift scheduling and attendance reporting enhancements, notifications, loyalty programs, receipts, automated summaries, PWA support and potentially multi-business support.

## 12. Decisions and assumptions to verify

Confirmed: one owner with multiple branches; owner-only enrollment of workers including barbers; owner-only barber deduction recording with a required reason; barbers can view their own deductions; deductions are excluded from expense and profit reports; barbers and authorized managers record haircuts; barbers rotate among branches and can hold overlapping assignments to different branches; no payroll or commission module; amount-only haircut tracking; manager approval of barber-recorded haircuts; receptionist/cashier role.

Directly enrolled workers use their worker ID and password. The Super Admin hands the worker a one-time code for first-time setup or password recovery.

Proposed defaults requiring owner confirmation: cashier-recorded transactions require approval; manager/owner entries are automatically approved; owner may also approve pending haircuts; receptionist and cashier share one role; managers may cover multiple assigned branches; the owner manages branch assignments; barber rotation uses branch assignments and branch switching; shift scheduling stays outside the MVP; correction/void policy; GHS currency, Africa/Accra timezone, Monday-start weeks, service-date reporting and optional exports/receipt attachments. These defaults are documented rather than treated as explicitly confirmed decisions.

This document is a requirements reference, not evidence that the application or GitHub repository has already been implemented.
