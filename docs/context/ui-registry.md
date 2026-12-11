# UI Registry

Component inventory for the Multi-Branch Barbering Management System. Maintain this file alongside `ui-rules.md` and `theme-and-design-tokens.md`. Check it before adding components.

## Installed shadcn/ui Components

No installations have been verified yet. Add a row only after checking the actual project files.

| Component | File path | Installation date | Notes |
| --------- | --------- | ----------------- | ----- |

## Approved UI dependencies

| Dependency                | Purpose                | Installation status                                                                                                                                                         |
| ------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| shadcn/ui Sidebar         | Collapsible navigation | Not verified                                                                                                                                                                |
| @tanstack/react-table     | Advanced tables        | Not verified                                                                                                                                                                |
| Sonner                    | Toast notifications    | Not verified                                                                                                                                                                |
| Inter via next/font/local | Primary font           | Inter 4.1 bundled in `src/app/fonts/`                                                                                                                                       |
| @clerk/nextjs             | Authentication UI      | Staff portal dialogs and account menu at `/` (`src/app/page.tsx`), with centered branding and sign-in introduction. The `auth.jpeg` panel appears from the `lg` breakpoint. |

## Reusable application patterns

| Component   | Purpose                                             | Status  |
| ----------- | --------------------------------------------------- | ------- |
| AppSidebar  | Role-based collapsible navigation                   | Planned |
| ThemeToggle | Light and dark mode selection                       | Planned |
| DataTable   | Shared advanced table pattern                       | Planned |
| PageHeader  | Shared page heading and actions                     | Planned |
| StatusBadge | Consistent workflow statuses                        | Planned |
| StatCard    | Dashboard metric on the shared neutral card surface | Planned |

## Custom pattern exceptions

Record the reason an existing primitive cannot satisfy a requirement before introducing a custom replacement. No exceptions recorded.

## Maintenance

- Follow the [local setup instructions](../../README.md#local-setup) to run the app and check UI changes.
- Pull requests run lint, formatting, and build checks through the [PR Checks workflow](../../.github/workflows/pr-checks.yml).
- Supply database-backed data to UI through the server. The [`users` schema](../../src/db/schema/index.ts) stores application roles and account status. Database setup is documented in [library-docs.md](library-docs.md#neon-and-drizzle).
- The signed-in staff portal registers the Clerk identity in the application, shows progress after a short delay, and offers a retry if registration is unavailable.
- The signed-out staff portal opens the Clerk sign-up dialog from an underlined action with a pointer cursor below the primary sign-in button.
- The portal automatically routes staff to the dashboard or account status after synchronization. Both destinations provide the Clerk account menu.
- Use `bunx --bun shadcn@latest add <component>` for missing primitives.
- Register actual installed components, paths and modifications.
- Update this registry whenever a component or reusable pattern is added or removed.
- Use the [Vercel React Best Practices skill](../../.agents/skills/vercel-react-best-practices/SKILL.md) when implementing or reviewing React and Next.js components.
- Use the [shared theme tokens](theme-and-design-tokens.md) for button variants, card surfaces, sidebar selection and status badges.
