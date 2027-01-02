# UI Registry

Component inventory for the Multi-Branch Barbering Management System. Maintain this file alongside `ui-rules.md` and `theme-and-design-tokens.md`. Check it before adding components.

## Installed shadcn/ui Components

| Component   | File path                            | Installation date | Notes                                                      |
| ----------- | ------------------------------------ | ----------------- | ---------------------------------------------------------- |
| Button      | `src/components/ui/button.tsx`       | 2026-12-11        | Uses the shared destructive colors and a pointer cursor.   |
| Input       | `src/components/ui/input.tsx`        | 2026-12-11        | Branch details.                                            |
| Label       | `src/components/ui/label.tsx`        | 2026-12-11        | Branch forms and branch selector.                          |
| Textarea    | `src/components/ui/textarea.tsx`     | 2026-12-11        | Optional branch description.                               |
| Table       | `src/components/ui/table.tsx`        | 2026-12-11        | Branch directory.                                          |
| Badge       | `src/components/ui/badge.tsx`        | 2026-12-11        | Branch status uses the shared success and neutral pairs.   |
| Card        | `src/components/ui/card.tsx`         | 2026-12-11        | Dashboard sales metrics.                                   |
| Chart       | `src/components/ui/chart.tsx`        | 2026-12-23        | Business performance trend and branch charts.              |
| Select      | `src/components/ui/select.tsx`       | 2026-12-11        | Branch directory selection with reduced-motion support.    |
| AlertDialog | `src/components/ui/alert-dialog.tsx` | 2026-12-11        | Confirms deactivation and uses a theme-token overlay.      |
| Sidebar     | `src/components/ui/sidebar.tsx`      | 2026-12-11        | Desktop icon collapse and mobile navigation drawer.        |
| Breadcrumb  | `src/components/ui/breadcrumb.tsx`   | 2026-12-11        | Dashboard and branch navigation.                           |
| Sheet       | `src/components/ui/sheet.tsx`        | 2026-12-11        | Mobile drawer with a theme-token overlay and close button. |
| Tooltip     | `src/components/ui/tooltip.tsx`      | 2026-12-11        | Labels for collapsed sidebar links.                        |
| Separator   | `src/components/ui/separator.tsx`    | 2026-12-11        | Sidebar dependency.                                        |
| Skeleton    | `src/components/ui/skeleton.tsx`     | 2026-12-11        | Sidebar dependency.                                        |

## Approved UI dependencies

| Dependency                | Purpose                | Installation status                                                                                                                                                         |
| ------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| shadcn/ui Sidebar         | Collapsible navigation | Installed for protected dashboard routes.                                                                                                                                   |
| Recharts                  | Interactive charts     | Loaded on demand in Business performance.                                                                                                                                   |
| @tanstack/react-table     | Advanced tables        | Not verified                                                                                                                                                                |
| Sonner                    | Toast notifications    | Not verified                                                                                                                                                                |
| next-themes               | Theme preferences      | Installed in `src/app/layout.tsx`. Defaults to Light and saves the selected Light or Dark theme.                                                                            |
| Inter via next/font/local | Primary font           | Inter 4.1 bundled in `src/app/fonts/`                                                                                                                                       |
| @clerk/nextjs             | Authentication UI      | Staff portal dialogs and account menu at `/` (`src/app/page.tsx`), with centered branding and sign-in introduction. The `auth.jpeg` panel appears from the `lg` breakpoint. |

## Reusable application patterns

**Audit logs** opens `/audit-logs` from the Super Admin sidebar. The read-only history reuses PageHeader, the payroll Selector, date inputs, search, buttons and disclosure controls. Search by staff name, Staff ID, sale reference, action or record ID. Filter by action, recorded branch and inclusive Ghana dates. **No single branch** includes assignment changes and business-wide events. Sort by newest or oldest and page through 20 results at a time. Expand an event for the record ID and available before and after values. The route has loading, empty, invalid-date and retry states.

The staff dashboard header links assigned cashiers and managers to **Record sale**. Barbers and managers enabled as barbers can open **My performance** for the selected period across all branches.

The shared `SalesTable` shows 20 rows per page. Owners and managers can sort **Sales by barber** by revenue, customers, services or name. Sorting returns to page one. The owner’s **Business performance** comparison stays selected. In **My performance**, the branch, daily and weekly tables have independent Previous and Next links. After a live refresh, an unavailable page falls back to the last available page.

Selecting a day on the **Customer activity** map opens the hourly report with the current comparison and barber sort. Changing the reporting period also preserves the sort.

The Super Admin dashboard shows **Sales overview** before **Business overview**, which includes business-wide branch and staff counts. Today’s attendance and the missed check-in link follow the header branch selector. The other review links open all pending time off, staff activations, payroll approvals and payment disputes. The review list and payroll card share one payroll read per request.

**Workforce performance** opens `/dashboard?view=workforce` for the Super Admin. It uses the header branch selector, period links, custom dates, role and staff filters, sorting and 20 staff per page. Current distribution counts active staff by primary role at each assigned branch. Attendance follows the check-in branch and approved time off follows assignments. **No check-in** counts past assigned days without a confirmed or pending arrival at any branch, approved leave or an off day. It has no effect on pay. Service totals use approved sales at the service branch and commission earned at the time of each sale.

The Super Admin’s **Business performance** button opens a dedicated report on `/dashboard?view=performance`. **Back to dashboard** restores the regular view. The report uses the header branch selector, the dashboard period links, **Last year** and a custom day or range. The **Compare** switch defaults to Off. Turning it on selects **Previous period** and shows **Choose dates**. The active comparison carries over when the reporting period changes. Turning it off hides the options and indicators while retaining the reporting dates. The switch uses the shared Button with a stable label, a visible On or Off state and the primary token when enabled.

The report groups revenue, expenses, operational profit or loss and margin above a full-width trend chart. **View figures** shows the underlying amounts. A compact activity row combines sales and customers served, then shows services and voids. **Customer activity** and **Highlights** sit side by side on wide screens and stack on mobile. Select a heatmap date to see hourly results. All branches adds a comparison bar chart and table before the barber breakdown.

The Super Admin’s **Live Cameras** sidebar link opens `/cameras` with a matching breadcrumb, a CCTV icon and “Coming up soon”.

| Component   | Purpose                                                           | Status                                                                   |
| ----------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------ |
| AppSidebar  | Role-based collapsible navigation                                 | Used across dashboard and branch pages.                                  |
| AppHeader   | Sidebar toggle, breadcrumbs, theme control and Clerk account menu | Used across dashboard and branch pages.                                  |
| ThemeToggle | One-click Light and Dark toggle                                   | Used in the dashboard header (`src/components/layout/theme-toggle.tsx`). |
| DataTable   | Shared advanced table pattern                                     | Planned                                                                  |
| PageHeader  | Shared page heading and actions                                   | Used on the dashboard and branch pages                                   |
| StatusBadge | Consistent workflow statuses                                      | Planned                                                                  |
| StatCard    | Dashboard metric on the shared neutral card surface               | Used for sales, expenses and operating results                           |

## Custom pattern exceptions

Record the reason an existing primitive cannot satisfy a requirement before introducing a custom replacement. No exceptions recorded.

## Payroll

The staff Dashboard uses `MonthlyEarnings` for daily and weekly commission, monthly gross, deductions, advance repayments and expected net pay. **View My Earnings** opens the detailed history. The Super Admin Dashboard uses `MonthlyPayroll` above the all-period totals. The table shows commission by sale date, pay by scheduled payday and totals across branches. Each staff name links to that worker’s payroll periods.

Enrollment, Edit staff and bulk level changes use month-end pay. **Payroll settings → Monthly pay and recovery** sets the recovery limit for first-time setup. Existing terms retain their saved limit. The Staff profile and My Earnings retain the detailed schedule breakdown.

The user confirmed browser testing of the monthly payroll dashboards and compensation forms.

Phase 10 adds `PayrollSummary` to the Super Admin’s **Dashboard → Business performance** report. The summary follows the branch, period and Compare controls. **Payroll by branch** expands under All branches to show salary, commission, bonuses, recovered deductions and profit after payroll, including an Unallocated row. A dash indicates an undefined margin at zero revenue. The expense form warns about duplicate payroll costs during entry and correction without revealing payroll figures.

Phase 9 adds `PayrollBell` to the header. A Sheet shows the active account's paginated history, unread count, record links and individual or bulk read controls. Opening an unread notification marks that item as read and updates the bell count. Canceling the unsaved changes prompt preserves its unread status. **Mark as read** and **Mark all as read** remain available without opening a destination. Staff open **My Earnings → My payslips**. The owner opens saved approvals under **Payroll → Payroll periods**. Both use `Payslip` with a print action and private PDF download. **Payroll → Exports** lets the owner select a month for a PDF summary or an Excel workbook with Earnings, Commissions, Payments and Outstanding sheets.

Phase 8 adds **Bonuses** at `/payroll?view=bonuses` and **Advances** at `/payroll?view=advances` for the Super Admin. `PayrollEntryForm` reuses Choice, PayInput, Input, Label, Textarea, Button and AlertDialog. Review the worker, amount, date and reason or repayment schedule before saving. `EntryHistory` lists dated bonuses and shows principal, approved repayments and outstanding balances with expandable repayment history. The Staff profile and each worker's own earnings preview reuse this history. The owner dashboard separates repaid and outstanding advances.

Phase 7 adds **Payments** at `/payroll?view=payments`, linked from payroll periods and Staff profiles. The Super Admin reviews full, partial or bulk amounts in an AlertDialog before recording an external payment. History shows allocations, disputes, corrections and reversals. **My payments** in My Earnings lets staff mark their own payments received or disputed. `PaymentForm` reuses Choice, Input, Label, Textarea and Button. Payroll periods show paid and outstanding amounts with separate overdue and dispute flags.

Phase 6 adds **Payroll periods** at `/payroll?view=periods`, beside Staff compensation and Payroll settings. The owner can filter by staff, branch, payday range, agreement and status. Each result shows the full worker payday across branches. Expand a result to review salary days, sales, deductions and previous approvals. `ApprovalButton` uses AlertDialog for confirmation. `PayrollTotals` appears on the owner Dashboard and above the paginated list. **View payroll history** opens the list for one staff profile.

Phase 5 adds **My Earnings** at `/earnings` to staff navigation, the breadcrumb and the Dashboard preview. The Super Admin uses Payroll and Staff profiles. The page reuses `PeriodFilter`, `formatPesewas`, `reportDate` and `EarningsSummary`. The date range covers all branches. Earnings by work date, deductions by effective date and recoveries by payday appear above the separate overall balance. Commission and deduction activity uses 20 rows per page. Missing terms and invalid ranges have explicit messages. No new UI dependency was added.

Phase 4 extends `PeriodEarnings` with **Earnings preview** on the worker Dashboard and owner's Staff profile. The summary shows estimated net, estimated deductions and remaining debt across all branches from the first agreement. Each period retains its gross figures and adds estimated deductions and net earnings. Existing balances appear under **Opening balances included**. Only the owner can use **Add opening balance**. `OpeningBalanceForm` in `workers/payroll-form.tsx` reuses the compensation choice and amount controls, date input, reason and review dialog.

The owner confirmed browser checks for payroll Phases 1–7.

Phase 3 adds **Gross earnings** on each compensated worker's Dashboard and their owner-only Staff profile. The shared `PeriodEarnings` server component displays full salary, earnings so far, gross due and payday for each schedule across all branches. **Previous pay periods** expands to show the preceding period for each component. Only the owner sees **Salary by branch**, including unallocated accrual. Workers with no effective terms have no preview.

In Phase 2, **Transactions** shows the applied rate and commission on eligible approved sales to the provider and Super Admin. Open a sale to see **Gross commission**. **My performance** shows the selected period's gross commission before deductions and a branch column when any sale has a rate. A configured 0% shows GHS 0.00. A dash in the branch column means no qualifying sales. The shared StatCard and Table keep the same operational metrics for other views.

The [payroll specification](payroll.md) adds a Compensation section to Staff, an owner-only Payroll area, private My Earnings, dashboard summaries, a notification bell and payslips.

**Attendance** includes **Leave & Off Days** for personal requests, date ranges, estimated pay, reasons and decision history. The Super Admin can record approved dates directly and review **Pending Requests**. **Review time off** preserves the selected staff member, leave type, dates and reason while showing the estimate or a validation error. Editing a field requires a fresh review. The form clears after **Approve time off** or **Send request** succeeds. The shared notification bell links to the relevant tab. Attendance shows approved days instead of the clock-in form. Payroll settings includes daily leave amounts and **Leave pay** appears separately in earnings and statements.

**Leave & Off Days** shows the annual allowance, approved days used and remaining days for the start year. Staff see their own balance and the Super Admin sees the selected worker’s balance. Reviewing leave shows the projected balance for each affected year alongside estimated pay. Over-limit requests show the available days for that year.

**Request history** shows each worker’s annual totals below approved leave dates without requiring a staff selection. Leave spanning two calendar years shows each year separately. The totals include all approvals for the year and reflect subsequent edits.

**Edit leave** opens a prefilled form from **Request history** or **Pending Requests** for the Super Admin. Pending and approved leave stays editable through its final day. A past start date is read-only. **Review changes** shows the revised dates and estimated pay. **Save changes** preserves the status, notifies the worker and returns to the original list. Off days and rejected or completed leave have no edit action.

**Staff level** in enrollment, Edit staff and Payroll → Staff compensation previews the selected pay terms. Providers can receive Probationary, Entry Level or Middle Level. Branch Manager requires a manager with **Also works as a barber** enabled. Cashiers and other non-providers retain the fixed salary input. Payroll settings has four level amounts. The staff profile shows the saved and scheduled level, where assigned.

**Barber → Locum Barber** in enrollment and Edit staff shows a **Payment type** selector. Commission shows the percentage and explains that leave is unpaid. Fixed monthly salary shows the amount in GHS and the existing branch share options. Select Locum Barber again to edit prefilled terms. Leave estimates distinguish unpaid days from days covered by a fixed salary.

Phase 1 uses `CompensationFields` and `PayrollForm` under `src/app/(dashboard)/workers/`. The Super Admin can configure optional compensation on enrollment or edit, see current and scheduled terms on staff profiles and open **Payroll** at `/payroll`. Search staff by name or ID, select eligible providers and review individual or bulk rate changes. **Payroll settings** prefills new agreements. The dashboard and Payroll flag missing setup. Existing Select, Label, Input, Textarea, Button and AlertDialog controls handle schedules, exact amounts and confirmation. No new primitives or packages were installed.

## Maintenance

- Formatting the metadata for migration 0022 left the deduction controls and history unchanged.
- **Deductions** shows a filtered total and paginated history with Manual and Automatic labels. Each worker sees their own amounts, reasons and dates. The Super Admin can filter by staff member or open **Add deduction** here or on an active worker’s profile. Review the staff member, GHS amount and required reason in AlertDialog before recording. Manual entries take effect today in Ghana.
- **Correct** and **Void** open the deduction form for a Super Admin. Confirm the staff member, date, original amount, change and required explanation in AlertDialog. Both histories mark corrected and voided entries, strike through their amounts and show the time and explanation. Only active entries count toward the filtered total. Attendance links to the day’s deductions when the original lateness charge was voided.

- **Attendance** shows barbers, branch managers and cashiers “Your shift starts at 8:00 am” and the GHS 0.50 rate before clock-in. Today’s attendance and Recent attendance show the confirmed arrival, start time, minutes late, rate and deduction. The Super Admin can see the same breakdown in Daily attendance. Managers see their own deductions only.

- **Expenses** uses the dashboard branch selector. Record a title and amount, with an optional description and receipt reference. Dates appear in history and reports only. New expenses use the Ghana date at save time and corrections retain the original date. Up to five matching titles from the current branch appear as buttons while typing. Cashiers see today’s entries and suggestions only, with **Correct** on their own entries. The Super Admin and managers can correct and void expenses and see filtered totals and counts. Search matches titles and descriptions. For the Super Admin, typing or clearing the search field applies the current dates after 300 ms and returns to the first page. The list, total and count update together. History labels corrected, voided and replacement entries and strikes through cancelled amounts. Corrections and voids require a reason and AlertDialog confirmation.
- **Operating results** on the dashboard uses StatCard for expenses, profit or loss and margin. It follows the selected period and branch. **View expenses** opens the matching date range. Only the Super Admin and managers see these figures. A dash means revenue is zero and the margin is undefined. The user confirmed that Expenses and the dashboard work in the browser.

- In **Transactions**, barbers see **Date** and **To (optional)**. Choose one day or a date range, then **Show transactions**. **Reset** restores personal history across all branches. Reference, branch and status appear in results only. The user confirmed the date filters work.

- **Dashboard** defaults to Today in Ghana. Period links and a custom date form update the URL. Separate StatCards show **Sales**, **Customers served**, services, revenue and voids. Each approved sale counts as one transaction and one customer. Dashboard and My performance tables use the same rule. The branch selector scopes the figures. Cashiers see today at their current branch. Operators see who is clocked in now. Only owners and managers see the Sales by barber table.
- **My performance** appears for barbers and managers enabled as barbers. It covers the signed-in worker across branches, including visits. The page shows generated revenue, attendance, branch totals, five popular services and daily and Monday-based weekly tables. The shared Table supports horizontal scrolling on small screens.

- **Transactions** opens a role-scoped list with search, status, date, branch and barber filters where applicable. The URL preserves filters and page when returning from details. Each sale shows its reference, Ghana service time, branch, barber, recorder, original prices, quantities, total and status. Voids show the reason and links connect corrected sales.
- **Void sale** requires a reason in AlertDialog. For the Super Admin, **Correct sale** opens quantity controls for original and additional services. **Review replacement** shows the new total and asks for a reason before saving. The user confirmed Transactions works in the browser.

- **POS** is available to the Super Admin, managers and cashiers. Select an active branch. Managers and cashiers can open the POS and save sales at assigned branches without a clock-in. **Customers today**, **Services today** and **Sales today** in GHS show the selected branch’s totals above the barber picker, including sales for providers who are no longer available. The Radix Popover combines a name search with up to five visible barber buttons and scrolls for more. Clocked-in barbers appear first. Each button shows a photo, name and today’s branch customer count. Only barbers with a confirmed open visit show **Clocked in**. Assigned barbers can receive sales before clock-in. Before clock-in is confirmed, the dialog says “You can record this sale now.” Once attendance is confirmed, the barber appears only at the clock-in branch until Ghana midnight. **Change** keeps the current cart.
- **POS services** opens on **Popular** with up to 12 available services ranked by approved quantities sold at this branch over 30 days including today. Branches without recent sales open on **All**. Typing searches the whole catalogue, then category buttons narrow the matches. Services show 6 per page on phones and 12 on larger screens. Select a card to add one. Cards show a photo or scissors icon, category, name, code when available, price and selected quantity. Adjust quantities in **Current sale** or expand the bottom summary on smaller screens. Sale review stays read-only. The user confirmed the updated POS works.
- **POS payment method** uses two labelled radio buttons above **Review sale** when the cart has items. Cash and Mobile Money start unselected. The choice appears in the confirmation, transaction list and details. **Sales today** shows each method’s total for this branch and a **Not recorded** row for any older sales without a method. The breakdown fits its widest row and keeps amounts aligned beside the labels. It sits alongside the sales total when space permits.
- The sale summary stays at the bottom on phones and beside the service list on large screens. **Review sale** opens AlertDialog with the branch, barber, service quantities, unit prices and total. **Record sale** confirms the sale. Changed prices require a fresh review. Success shows the reference and clears the cart.
- The dashboard shares one live connection per tab. Visible screens refresh after relevant changes, on focus, on reconnect and at Ghana midnight. Background refresh pauses for forms marked with unsaved changes outside the POS. At the POS, quantities survive refreshes within the same branch. If a barber becomes unavailable or a service or price changes during review, **Record sale** stays disabled until the operator resolves the change and reviews the sale again.

- Super Admins open **Services** from the sidebar. The user confirmed that Services works. The directory groups services by category and shows the standard GHS price, status and number of branch exceptions. The editor uses the existing Input, Select, Textarea and labelled checkboxes. Service photos are optional. The directory and POS show a scissors icon when there is no photo. The form only previews an existing photo. An edit keeps the current photo unless the Super Admin selects **Remove photo** or uploads a replacement. A blank override inherits the standard price. Clearing a branch checkbox hides the service there. Disabling a category hides all its services at the POS without changing their individual settings. The pencil icon opens the category or service editor. The adjacent trash button opens an AlertDialog. Confirming **Delete service** permanently removes it across branches. **Delete category** also removes all services in the category. The dialog explains the impact on services and past sales.
- **Services** starts with all categories collapsed. Each category header shows its status and total service count. Select the header to show or hide its services. Opening another category closes the previous one. Category edit and delete controls remain available when collapsed. Saving a category or service opens the saved category, including the destination when a service moves.
- **Add service** previews a read-only **Service code** below the category. The code uses the category initial (except General) and the service initials, with H for Cut. The server adds a number starting at 2 if a code is taken anywhere in the catalogue. **Edit service** keeps the saved code even when the name or category changes. A service without a code gets one on its next save. The directory, POS cards, cart and sale review show codes alongside names, such as **Cut Only (CHO)** for Children. POS search accepts codes in any letter case.
- Service photos use the same public JPEG, PNG and WebP upload flow as worker photos, up to 5 MB. The editor supports replacement and removal. The directory shows a scissors icon when no image is available.

- In **Staff**, choosing Branch Manager reveals **Also works as a barber** on enrollment and editing. It uses the existing labelled checkbox pattern. Enabling it shows the optional employment start date. The staff list and profile show both roles. Enabled managers see their own barber profile on the dashboard. Disabling it hides that profile and preserves its details.

- The header branch selector loads its options after the server resolves the signed-in account and request cookies. The user confirmed that switching branches works in the browser.

- The dashboard header shows the current branch on Dashboard, POS, the filtered Staff view and Attendance. The Super Admin can select any branch or All branches. Managers and barbers with multiple active assignments use the same Select. The previous content is hidden while the selection changes. Branch administration keeps its own directory filter.
- **Staff** opens the full directory for the Super Admin. The **Filter by role** dropdown offers **All staff**, **Barbers only**, **Branch managers only** and **Cashiers only**. Managers who also work as barbers appear in both applicable views. The barber view retains branch selection, contact details, status, employment start date and assignment history. Branch managers still see only active barber profiles at their selected branch. Barbers see their own profile on the dashboard.
- Live clock-in automatically uses the nearest active shop within 10 metres. The branch selector inside the attendance form is only for missed check-ins.

- **Attendance** shows **Clock in** once per eligible Ghana day. Confirmation shows the branch, arrival time and automatic midnight closure. Recent attendance shows **Day complete** for earlier confirmed arrivals. Staff can request a missed check-in for an assigned branch. The user reported testing the clock-in-only update.
- Owners and managers see daily arrivals and pending missed check-ins within their authorized scope.
- **My performance** shows days present, days late, approved leave, off days and active lateness deductions for the selected dates through today. The branch table includes days present.
- **Clock in** shows “Verifying your location…” and changes to “Improving location accuracy…” on one automatic retry. Staff see no measured distance, GPS accuracy value or radius. The phone prefers consistent readings and can use a single reading when stationary. Location sampling takes up to 20 seconds across both attempts. The Super Admin can check the pin and the 10-metre area with **Choose on map** before saving a branch. The restored 10-metre radius awaits an on-site phone check.
- On both branch forms, **Use my location** selects the device location even when the map is open. Saving the branch applies the selection. New branches require a location. The optional **Location name** field accepts a street, neighbourhood or town. Editing the name leaves the pin in place.
- On phones, the branch directory gives **Branch** and **Location** more room and scrolls horizontally within the table. Long names and addresses wrap without truncation.
- The branch directory links each location name to the saved map coordinates. With [Geoapify configured](library-docs.md#geoapify), unnamed pins use the nearest street or locality returned by the lookup. Saving the name skips future lookups for that pin. If no name is available, the directory shows only **View on map**. The branch editor still supports manual names. The interactive map retains its OpenStreetMap credit.
- **Choose on map** opens the [BranchLocationMap](<../../src/app/(dashboard)/branches/branch-location-map.tsx>) for manual selection. The map also opens if location access fails or no valid reading arrives. It shows one shop pin and the same 10-metre check-in radius used by the server. It uses OpenStreetMap tiles and shared Button controls because the installed primitives do not provide an interactive geographic map.

- Follow the [local setup instructions](../../README.md#local-setup) to run the app and check UI changes.
- Pull requests run lint, formatting, and build checks through the [PR Checks workflow](../../.github/workflows/pr-checks.yml).
- Supply database-backed data to UI through the server. The [`users` schema](../../src/db/schema/index.ts) stores application roles and account status. Database setup is documented in [library-docs.md](library-docs.md#neon-and-drizzle).
- The signed-in staff portal registers the Clerk identity in the application, shows progress after a short delay, and offers a retry if registration is unavailable.
- The signed-out staff portal offers Clerk signup, Clerk sign-in and Staff ID sign-in. Pending email accounts see instructions to contact the Super Admin for their Staff ID and activation code.
- The portal automatically routes staff to the dashboard or account status after synchronization. Both destinations provide the Clerk account menu.
- The dashboard account button displays the signed-in worker's saved profile photo when available. It opens the Clerk account menu and falls back to the Clerk avatar if the photo is unavailable.
- Super Admins open the branch directory from the sidebar. The directory can show all branches or one branch, including inactive branches. The create and edit forms preserve entered values after validation errors.
- Directory rows display branch names as row headings and use a Radix dropdown on the right for edit and status controls. The directory and editor share the deactivation confirmation.
- The branch editor centers its heading, form, and status section within the dashboard content area.
- Super Admins use **Staff** → **Enroll staff** for all roles. Each person appears once with a photo, name, Staff ID, role and buttons to view, edit or delete their profile. The delete button uses AlertDialog to confirm permanent removal of the local account, profile and branch assignments.
- Enrollment and editing start with a circular avatar preview and a photo button for JPEG, PNG, or WebP images up to 5 MB. The form explains that anyone with the photo link can view it. The detail page shows the avatar, Staff ID and current assignments. Changes to branch assignments are made on the edit page. See the [UploadThing setup](library-docs.md#uploadthing) for storage settings.
- Enrollment accepts an optional photo, surfaces save errors above the form, and opens the saved profile with a success message and Staff ID. A failed photo upload can be retried or skipped without re-entering the worker's details.
- **Staff** has separate **Deactivate** (person-minus) and **Delete** (trash) actions. Each opens its own AlertDialog. Deactivation blocks app access and ends current assignments while keeping history. When linked records prevent deletion, the error directs the Super Admin to Deactivate.
- Enrollment and editing include an optional Guarantor section with name and phone inputs. Both fields must be filled or cleared together. The staff profile shows the saved values or “Not provided” for each field.
- The Super Admin’s optional Bank details section uses the shared Label, Input and Button components. Only the final four account digits appear after saving. Replace account uses blank fields. Remove bank details opens an AlertDialog, and Keep saved account cancels a pending change before saving. The staff directory omits bank information.
- The staff directory, profile, enrollment confirmation and access code panel display Staff IDs such as `EHS-IT-45` with a random two-digit number from 10 to 99. Staff sign-in, activation and password reset accept only EHS IDs, including lowercase input. An invalid ID shows the expected format.
- The staff portal links to `/worker-sign-in`. For setup and reset, workers verify their ID and one-time code before the new password fields appear. The password must contain 8 to 64 characters. An eye icon in the password field shows or hides the password. The Super Admin generates the 12-character code from the staff profile.
- During staff setup and reset, a `form_password_pwned` error shows “This password has been used before. Choose another one.”
- The avatar picker announces when a photo is selected or uploading. The staff profile confirms when the uploaded photo has been saved.
- Use `bunx --bun shadcn@latest add <component>` for missing primitives.
- Register actual installed components, paths and modifications.
- Update this registry whenever a component or reusable pattern is added or removed.
- Use the [Vercel React Best Practices skill](../../.agents/skills/vercel-react-best-practices/SKILL.md) when implementing or reviewing React and Next.js components.
- Use the [shared theme tokens](theme-and-design-tokens.md) for button variants, card surfaces, sidebar selection and status badges.
