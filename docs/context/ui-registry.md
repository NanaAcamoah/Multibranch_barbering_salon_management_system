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
| Card        | `src/components/ui/card.tsx`         | 2026-12-11        | Dashboard branch totals.                                   |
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
| @tanstack/react-table     | Advanced tables        | Not verified                                                                                                                                                                |
| Sonner                    | Toast notifications    | Not verified                                                                                                                                                                |
| Inter via next/font/local | Primary font           | Inter 4.1 bundled in `src/app/fonts/`                                                                                                                                       |
| @clerk/nextjs             | Authentication UI      | Staff portal dialogs and account menu at `/` (`src/app/page.tsx`), with centered branding and sign-in introduction. The `auth.jpeg` panel appears from the `lg` breakpoint. |

## Reusable application patterns

| Component   | Purpose                                             | Status                                  |
| ----------- | --------------------------------------------------- | --------------------------------------- |
| AppSidebar  | Role-based collapsible navigation                   | Used across dashboard and branch pages. |
| AppHeader   | Sidebar toggle, breadcrumbs and Clerk account menu  | Used across dashboard and branch pages. |
| ThemeToggle | Light and dark mode selection                       | Planned                                 |
| DataTable   | Shared advanced table pattern                       | Planned                                 |
| PageHeader  | Shared page heading and actions                     | Used on the dashboard and branch pages  |
| StatusBadge | Consistent workflow statuses                        | Planned                                 |
| StatCard    | Dashboard metric on the shared neutral card surface | Used for branch totals                  |

## Custom pattern exceptions

Record the reason an existing primitive cannot satisfy a requirement before introducing a custom replacement. No exceptions recorded.

## Maintenance

- Follow the [local setup instructions](../../README.md#local-setup) to run the app and check UI changes.
- Pull requests run lint, formatting, and build checks through the [PR Checks workflow](../../.github/workflows/pr-checks.yml).
- Supply database-backed data to UI through the server. The [`users` schema](../../src/db/schema/index.ts) stores application roles and account status. Database setup is documented in [library-docs.md](library-docs.md#neon-and-drizzle).
- The signed-in staff portal registers the Clerk identity in the application, shows progress after a short delay, and offers a retry if registration is unavailable.
- The signed-out staff portal opens the Clerk sign-up dialog from an underlined action with a pointer cursor below the primary sign-in button.
- The portal automatically routes staff to the dashboard or account status after synchronization. Both destinations provide the Clerk account menu.
- Super Admins open the branch directory from the sidebar. The directory can show all branches or one branch, including inactive branches. The create and edit forms preserve entered values after validation errors.
- Directory rows display branch names as row headings and use a Radix dropdown on the right for edit and status controls. The directory and editor share the deactivation confirmation.
- The branch editor centers its heading, form, and status section within the dashboard content area.
- Use `bunx --bun shadcn@latest add <component>` for missing primitives.
- Register actual installed components, paths and modifications.
- Update this registry whenever a component or reusable pattern is added or removed.
- Use the [Vercel React Best Practices skill](../../.agents/skills/vercel-react-best-practices/SKILL.md) when implementing or reviewing React and Next.js components.
- Use the [shared theme tokens](theme-and-design-tokens.md) for button variants, card surfaces, sidebar selection and status badges.
