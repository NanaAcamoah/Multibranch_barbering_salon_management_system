# UI Rules

Implementation standards for the Multi-Branch Barbering Management System. Follow `project-overview.md` for business requirements, `architecture.md` for technical decisions, and `theme-and-design-tokens.md` for all visual tokens. Do not redefine those tokens here.

## Confirmed UI decisions

- Collapsible shadcn/ui sidebar navigation.
- Inter as the primary font, configured in `theme-and-design-tokens.md`.
- Light and dark mode support, with theme implementation defined in `theme-and-design-tokens.md`.
- TanStack Table for advanced tables.
- Sonner for toast notifications.
- Separate `theme-and-design-tokens.md` and `ui-registry.md` documentation.

These decisions are approved requirements, not optional recommendations.

## 1. Design principles

- Build a professional operational dashboard, not a public barber shop marketing website.
- Prioritize fast POS entry, clear branch context, accurate financial information and efficient attendance reviews.
- Prefer simple, reusable patterns over decorative elements or premature abstractions.
- Use consistent terminology and sentence-case labels.

## 2. Component library

Use shadcn/ui for buttons, inputs, selects, dialogs, tables, badges, cards, sheets, sidebars and other available primitives. Never recreate a primitive unnecessarily. Check existing components and `ui-registry.md` before installing anything.

```bash
bunx --bun shadcn@latest add <component>
```

Register installed components and justified custom patterns in `ui-registry.md` from the first component installation. Do not add competing UI libraries without approval. Keep primitives in `src/components/ui/` and application-specific components separate.

## 3. Responsiveness

All roles must be able to use the application on mobile, tablet and desktop. Never impose a desktop-only guard.

- Use mobile-first layouts; forms start with one column and expand when space permits.
- Use responsive dashboard grids, for example `grid-cols-1 sm:grid-cols-2 xl:grid-cols-4`.
- Keep primary mobile controls approximately 44px tall or wide where practical.
- Avoid fixed page widths and page-level horizontal overflow. Allow local table scrolling.
- Use mobile-friendly lists for frequent transaction workflows; retain access to all details and actions.
- Dialogs must fit the viewport. Never disable browser zoom.

## 4. Shared dashboard shell

Use one shared dashboard layout for all roles, with a collapsible shadcn Sidebar, header, breadcrumbs and main content. On mobile, navigation opens in a sheet. Do not duplicate shells in individual pages.

- Desktop sidebar: approximately 16rem expanded, with an icon-only collapsed state and tooltips.
- Main content: `mx-auto w-full max-w-screen-2xl`; use the page spacing defined in the token document.
- Header: sticky, with sidebar trigger, breadcrumbs where space allows, current branch context, theme control and user menu.
- Keep content in normal document flow. Reserve overlays for navigation and focused interactions.
- Notifications are optional until the corresponding feature is approved and implemented.

## 5. Role-based navigation

| Role           | Navigation                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Super Admin    | Dashboard, POS, Transactions, Services, Attendance, Deductions, Branches, Staff, Expenses, Reports, Audit logs, Settings |
| Branch Manager | Dashboard, POS, Transactions, Attendance, Deductions, Staff, My performance if enabled as a barber, Expenses, Reports    |
| Barber         | Dashboard, Transactions, Attendance, Deductions, My performance                                                          |
| Cashier        | Dashboard, POS, Transactions, Attendance, Deductions, Expenses                                                           |

Use Lucide icons, active route indicators and meaningful pending counts. Hide unauthorized links and actions. Navigation visibility is not an authorization boundary; enforce permissions on the server. Cashier permissions follow the approved business requirements, not this navigation example.

## 6. Branch context

- Super Admin can select individual branches or All Branches; managers can select only assigned branches.
- Barbers and managers with multiple active assignments can switch between them. Staff with one active assignment see the branch name. Cashiers cannot switch.
- Clock-in uses the nearest active shop within 10 metres, independent of the header selection.
- Use Select or Combobox; support search for long branch lists.
- On branch changes, mask old branch data until the new authorized data is ready. Preserve selection where appropriate.
- Require a specific eligible branch for haircut and expense creation; All Branches is a reporting context only.
- Never expose unauthorized branches in filters, search, cached data or loading states.

## 7. Header, breadcrumbs and account menu

Use shared `AppHeader`, `AppBreadcrumbs` and `UserMenu` components. Breadcrumbs use readable labels, real ancestor routes and a non-clickable current page. Collapse long trails on mobile. Do not display raw IDs as labels.

Use Clerk profile images with initials fallback, name, email, role, profile action and sign out. Do not duplicate account menus. Keep page-specific actions out of the global header.

## 8. Page headers and cards

Every dashboard page uses `PageHeader` with title, optional description and actions. Actions wrap or stack on small screens. Use Card for related information. Use the shared `card`, `card-foreground` and `border` tokens for flat, neutral cards in both themes. Use the accent pair for selected states and small highlights. Avoid nested cards, gradients and decorative shadows.

## 9. Dashboard statistics

Use a reusable `StatCard` with label, value, optional icon, comparison, loading state and destination. Identify the reporting period. Keep cards aligned and avoid fabricated trends. Missing values are not zero. An expense increase is not automatically a positive trend.

The owner sees consolidated figures. Managers see assigned branch operations. Cashiers see today’s branch activity. Barbers see their own results. Restrict expense, profit and barber comparisons to authorized roles. Show sales, service counts, revenue, voids and active barbers where permitted.

## 10. Buttons and actions

Use shadcn Button variants: default for primary actions, secondary or outline for alternatives, ghost for tertiary and icon actions, destructive for destructive operations, link for text navigation. Use one visually dominant action per group. Provide accessible names for icon-only controls. Use descriptive labels such as Record haircut, Approve transaction and Save changes. Prevent duplicate submissions and show progress. Explain unavailable actions where appropriate.

Use the logo-derived `primary` and `primary-foreground` pair for the main action. Use the `destructive` pair with an explicit action label for irreversible operations. Use readable text with badge and validation colors.

## 11. Forms

Use shadcn form controls with React Hook Form and Zod where appropriate. Provide visible labels, required markers, helper text and inline validation. Never substitute placeholders for labels. Preserve values after failures; validate on the server as well as the client. Warn before discarding meaningful unsaved changes. Keep business logic outside presentation components.

For money inputs, show currency, use decimal input mode, accept at most two decimal places and reject invalid values rather than silently rounding. Follow business rules for allowed amounts.

## 12. POS recording

- Require a specific active branch. Cashiers and managers need a current assignment there. The Super Admin can use any active branch. Opening the POS and recording sales do not require the operator to clock in.
- Show today’s branch totals for customers, services and sales in GHS above barber selection. Count one customer per approved sale and sum service quantities separately. Use the same approved gross revenue as the dashboard.
- Show active assigned barbers and opted-in managers without a status label until a confirmed arrival. Show **Clocked in** only at the confirmed branch, including for visitors. Reset the confirmed branch at Ghana midnight. Keep the photo, name and today’s branch customer count for each barber visible.
- Show searchable service cards with category filters, optional photos, fallback icons, branch prices and quantity controls. Use a bottom summary on phones. Exclude manual price changes, discounts, backdating, payment processing and receipt controls.
- Require Cash or Mobile Money in Current sale with no default. Show both amounts alongside Sales today and include Not recorded when applicable.
- Confirm the barber, items, payment method and total before submission. Prevent duplicates. Reset for the next customer after success. Preserve the cart and payment choice during live updates and ask for confirmation if prices change.

## 13. Transaction status and corrections

Show Approved or Voided using the shared status tokens. Sales are automatically approved. Keep attendance reviews separate. Show reference, operator, branch, service time, barber, items, prices and total in transaction details. Confirm voids with a mandatory reason. Managers can void same-day sales in scope except their own services. The owner can void any sale and correct an existing sale through a linked replacement.

## 14. Tables and filtering

Use shadcn Table for presentation and TanStack Table for advanced table functionality such as sorting, filtering and pagination. Share table and toolbar patterns across branches, workers, transactions, expenses, reports and audit logs.

- Use consistent column spacing, subtle row separators and accessible headers; right-align numeric values.
- Provide explicit record links and row action menus. Never wrap a table row in an anchor.
- Paginate large datasets and support relevant sorting, search, date, status and authorized branch filters.
- Debounce server-backed search, reset pagination on filter changes and provide reset controls.
- Preserve filters when returning from details; use URL parameters for shareable report views where appropriate.
- Distinguish no records from no matching results. Never leak unauthorized data via filters or exports.

## 15. Financial and date presentation

Use shared formatting utilities. Proposed defaults are GHS (`en-GH`), two decimal places, `Africa/Accra` and Monday-to-Sunday reporting weeks. Use readable dates such as `9 Dec 2026, 9:30 AM`. Clearly label reporting periods.

Only approved haircut transactions contribute to official revenue and counts; use service date, not approval date. Distinguish gross revenue, voids, expenses and operational profit. Barber-generated revenue is not personal earnings. Use a minus sign for negative values and a dash for unavailable values. Never calculate authoritative totals in presentation components.

## 16. Charts

Use shadcn Chart with Recharts. Prefer bars for comparisons, lines for trends and donut charts for expense breakdowns. Include titles, reporting periods, meaningful units, legends where needed and accessible summaries. Use chart tokens from the token document. Do not fabricate data, use misleading scales or rely on color alone. Handle mobile sizing and empty data.

## 17. Dialogs and confirmations

Use Dialog for short focused forms, AlertDialog for destructive or high-impact operations, Sheet or Drawer for mobile navigation and contextual controls. Use dedicated pages for complex forms. Avoid nested dialogs. Explain consequences of voiding records, deactivating branches, suspending workers and transferring barbers where appropriate. Do not confirm routine low-risk actions unnecessarily. Preserve form state on failure and restore keyboard focus on close.

## 18. Feedback and asynchronous states

Use Sonner for short operation feedback, inline messages for field errors and persistent alerts for important issues. Never expose raw exceptions or database errors. Never announce success before server confirmation.

- Loading: use Skeletons matching final content; use local progress indicators for mutations. Avoid layout shifts and stale cross-branch content.
- Empty: use a reusable EmptyState with title, explanation and authorized next action if useful. Distinguish empty search results.
- Error: use reusable ErrorState with actionable explanation, retry or safe navigation. Use Next.js error and not-found boundaries where appropriate.
- Handle unauthorized access, missing records, network failures, suspended accounts and inactive branches consistently.

## 19. Authentication and account status

Use Clerk authentication components with the shared branding. Support sign-in, registration/enrollment and restricted account status screens according to the approved enrollment workflow. Pending or inactive workers must not see protected dashboard content. Clearly explain status and next steps. Keep all authentication screens responsive.

## 20. Accessibility and UI copy

Use semantic HTML, visible focus, keyboard navigation, accessible names, heading hierarchy, associated validation messages and meaningful image alt text. Target WCAG AA. Respect reduced motion and browser zoom. Use plain English and consistent terms: Branch, Super Admin, Branch Manager, Barber, Cashier, Haircut transaction, Gross revenue, Operational expense, Operational profit, Pending approval, Approved, Rejected and Voided.

## 21. Shared component organization

Introduce components as needed, not all upfront: AppSidebar, AppHeader, AppBreadcrumbs, BranchSwitcher, UserMenu, ThemeToggle, PageHeader, StatCard, StatusBadge, DataTable, DataTableToolbar, EmptyState, ErrorState, ConfirmDialog, DateRangePicker, CurrencyInput and CurrencyDisplay.

Use `src/components/ui/`, `layout/`, `shared/`, `forms/`, `data-table/` and `charts/` where appropriate, consistent with `architecture.md`. Prefer Server Components unless interactivity requires a client boundary. Keep feature-specific components within their feature modules.

## 22. Completion checklist

- [ ] Shared shell and reusable primitives used.
- [ ] Visual styling follows `theme-and-design-tokens.md`.
- [ ] Mobile, tablet and desktop layouts tested.
- [ ] Role and branch permissions respected, including server enforcement.
- [ ] Loading, empty and error states implemented.
- [ ] Accessible forms, keyboard controls and focus behavior verified.
- [ ] Financial and date formats consistent.
- [ ] Duplicate submissions prevented and high-impact actions confirmed.
- [ ] No raw errors, unauthorized data or out-of-scope features exposed.

## Related documentation

- `project-overview.md`: business requirements.
- `architecture.md`: technical implementation.
- `theme-and-design-tokens.md`: visual system and theme rules.
- `ui-registry.md`: required component inventory, maintained as components are installed.
