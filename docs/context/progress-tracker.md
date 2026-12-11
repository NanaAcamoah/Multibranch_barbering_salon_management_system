# Project progress tracker

**Current phase:** Branch management

**Feature implementation:** In progress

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

| Milestone                                                                                                              | Status                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Authentication, Super Admin bootstrap and authorization                                                                | Development bootstrap and dashboard access verified                                             |
| Branch management and switching                                                                                        | Super Admin branch workflow verified in the browser. Staff switching awaits branch assignments. |
| Worker self-enrollment and approval, plus direct worker and barber enrollment by the Super Admin                       | Not started                                                                                     |
| Barber profiles and multi-branch assignments                                                                           | Not started                                                                                     |
| Haircut recording, approval, corrections and aggregation                                                               | Not started                                                                                     |
| Revenue, expenses and operational profit/loss                                                                          | Not started                                                                                     |
| Barber deductions recorded by the Super Admin with required reasons, plus read access for each barber's own deductions | Not started                                                                                     |
| Role-specific dashboards and reporting                                                                                 | Not started                                                                                     |
| Audit logging, security verification and automated tests                                                               | Not started                                                                                     |
| Production release                                                                                                     | Not started                                                                                     |

## Documentation updates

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
- The identity provisioning flow for directly enrolled workers remains open.
- Documented light and dark color tokens based on the EDDGIMA logo and checked contrast for the specified token pairs.
