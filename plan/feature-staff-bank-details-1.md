---
goal: Optional bank details for staff
version: "1.0"
date_created: 2026-12-23
last_updated: 2026-12-23
owner: EDDGIMA Hair Studios
status: Completed
tags: [feature, staff, privacy]
---

# Introduction

![Status: Completed](https://img.shields.io/badge/status-Completed-brightgreen)

The staff profile lets a Super Admin record one bank account per staff member across all branches. Automatic payments, account verification and payroll remain future work.

The development migration and automated banking checks are complete. Desktop and mobile browser verification remains pending.

## 1. Requirements & Constraints

- **REQ-001**: Allow enrollment without a bank account. If supplied, require bank name, account holder’s name and account number. Bank branch is optional.
- **REQ-002**: Keep saved details by default. Let the Super Admin replace the account or explicitly confirm removal. Preserve leading zeros.
- **SEC-001**: Require Super Admin access on the server. Encrypt bank details before database writes. Return only the bank, holder, branch and masked account number on the individual profile.
- **SEC-002**: Exclude bank values from directory results, audit entries, notifications, logs, URLs and error messages. Audit the actor, worker, time and type of change.
- **CON-001**: Leave existing staff, assignments, sign-in, deductions, expenses and reports unchanged. No payments or new packages.
- **PAT-001**: Reuse the shared staff form, server validation and transactional worker services. Keep bank details separate from the staff member’s branch assignments.

## 2. Implementation Steps

### Implementation Phase 1

- GOAL-001: Persist an optional account after approval of the fields and encryption approach.

| Task     | Description                                                                                                                                                                                                                                                             | Completed | Date       |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| TASK-001 | Add nullable `bank_details_encrypted` to `workerProfiles` in FILE-001. Generate and inspect the additive migration. Existing rows remain null.                                                                                                                          | Yes       | 2026-12-23 |
| TASK-002 | In FILE-002, use server-only authenticated encryption with Node.js crypto, a fresh nonce per write, a versioned payload and the worker ID as associated data. Use DEP-001. Reject banking changes when the key is unavailable.                                          | Yes       | 2026-12-23 |
| TASK-003 | After TASK-001 and TASK-002, extend `enrollWorker` and `editWorker` in FILE-002. Save changes and audit metadata in one transaction. Preserve the stored account on unrelated edits. Limit `getWorker` to a masked summary and exclude bank details from `listWorkers`. | Yes       | 2026-12-23 |

### Implementation Phase 2

- GOAL-002: Complete the staff flow after TASK-003 and verify each role’s access.

| Task     | Description                                                                                                                                                                                                                  | Completed | Date       |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------- |
| TASK-004 | In FILE-003, extend `WorkerForm` and `saveWorker` with optional bank details. Validate complete entries on the server, retain account numbers as digit strings and reject partial submissions. Never prefill a saved number. | Yes       | 2026-12-23 |
| TASK-005 | In FILE-004, pass the safe summary to `EditWorkerContent` and display it in `WorkerDetails`. Present explicit keep, replace and remove choices for existing accounts.                                                        | Yes       | 2026-12-23 |
| TASK-006 | After TASK-004 and TASK-005, run TEST-001 through TEST-003 and update FILE-005 with the implemented behavior and outstanding browser checks.                                                                                 | Yes       | 2026-12-23 |

## 3. Alternatives

- **ALT-001**: Requiring an account would block enrollment before the worker supplies banking information.
- **ALT-002**: A payment provider may later supply bank codes and recipient tokens. Choosing a provider now would expand the scope beyond staff details.

## 4. Dependencies

- **DEP-001**: Server secret `STAFF_BANK_ENCRYPTION_KEY` with 32 random bytes encoded as Base64 for AES-256-GCM. Document the variable in `.env.example` with no value. Keep each environment’s key outside the database and source control.

## 5. Files

- **FILE-001**: `src/db/schema/index.ts` and generated migration files under `drizzle/`.
- **FILE-002**: `src/server/services/workers.ts`.
- **FILE-003**: `src/app/(dashboard)/workers/worker-form.tsx` and `src/app/(dashboard)/workers/actions.ts`.
- **FILE-004**: `src/app/(dashboard)/workers/[workerId]/page.tsx` and `src/app/(dashboard)/workers/[workerId]/edit/page.tsx`.
- **FILE-005**: `docs/context/project-overview.md`, `docs/context/architecture.md`, `docs/context/ui-registry.md` and `docs/context/progress-tracker.md`.

## 6. Testing

- **TEST-001**: On an isolated database with synthetic data, check empty enrollment, partial input rejection, leading zeros, replacement, explicit removal and preservation after unrelated edits.
- **TEST-002**: Verify denied access for all staff roles, masked profile data, no sensitive output in audits or directory results, and safe failure on unavailable keys or unreadable records.
- **TEST-003**: Run TypeScript, lint and formatting checks. Ask the owner to verify enrollment, editing and the profile on desktop and mobile.

## 7. Risks & Assumptions

- **RISK-001**: Loss of a key makes saved details unreadable. Retain keys securely through backups and rotation. Never overwrite unreadable records during routine profile updates.
- **ASSUMPTION-001**: The implementation supports one account per staff member. Details remain unverified until a future payment integration validates the recipient.

## 8. Related Specifications / Further Reading

- [Staff enrollment](../docs/context/project-overview.md#54-worker-enrollment)
- [Architecture](../docs/context/architecture.md)
- [OWASP guidance on protecting stored data](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html)
