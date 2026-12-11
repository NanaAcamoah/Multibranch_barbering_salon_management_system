<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Read Before Anything Else

Read in this exact order before any implementation:

1. docs/context/project-overview.md
2. docs/context/architecture.md
3. docs/context/theme-and-design-tokens.md
4. docs/context/ui-rules.md
5. docs/context/ui-registry.md
6. docs/context/progress-tracker.md

## Rules That Never Change

- Never use hardcoded hex values or raw Tailwind color classes
- Update `progress-tracker.md` and `ui-registry.md` after every slice.
- Before any third party library — load its installed skill first,
  then read `docs/context/library-docs.md` for project-specific rules
- If the same problem persists after one corrective prompt —
  stop immediately and run /recover

## Available Skills

- `create-implementation-plan` — Read [the project skill](.github/skills/create-implementation-plan/SKILL.md) when asked to create an implementation plan.
- `grill-me` — Read [the project skill](.github/skills/grill-me/SKILL.md) when explicitly invoked. It delegates to [grilling](.github/skills/grilling/SKILL.md).
- `vercel-react-best-practices` — Read [the installed skill](.agents/skills/vercel-react-best-practices/SKILL.md) and its relevant rules when writing, reviewing, or refactoring React and Next.js code. Check framework APIs against the bundled Next.js documentation.
- `web-design-guidelines` — Read [the installed skill](.agents/skills/web-design-guidelines/SKILL.md) and its bundled guidelines when reviewing interface design, accessibility, or UX.
- `uploadthing-nextjs` — Read [the installed skill](.agents/skills/uploadthing-nextjs/SKILL.md) and the [project's UploadThing setup](docs/context/library-docs.md#uploadthing) when working on file uploads.

## Important Notes

- NEVER commit .env.keys
- ALWAYS follow existing code patterns. Ask permission before introducing a new pattern or changing an existing one.
- NEVER GUESS. Load the necessary skills before implementing a feature. Ask when unsure.
- NEVER should you break an existing logic or something that works while trying to fix another thing
- BE CONCISE in plan mode — keep plans short and scannable.
- Do NOT introduce new libraries unless explicitly requested. You may ask if library is needed to implement the task at hand, then proceed if given the permission to install.
- Do NOT refactor unrelated code
- Do NOT change file structure
- Prefer minimal, surgical changes
- Follow existing patterns exactly
- Ask before making architectural decisions
- Do NOT start a dev server or curl/fetch a running one to visually verify changes — a dev server may already be running under the user's own control. Ask the user to verify in-browser instead.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
