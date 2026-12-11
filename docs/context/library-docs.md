# Library documentation

## Clerk

- Follow the [Clerk Next.js App Router quickstart](https://clerk.com/docs/nextjs/getting-started/quickstart) and the bundled Next.js documentation for Proxy and Cache Components.
- Keep the Clerk secret key and webhook signing secret in local or deployment environment variables. Use only the publishable key on the client.
- Clerk handles identity and sessions. Application roles, account status, and branch permissions are enforced on the server using Neon, as described in [architecture.md](architecture.md).
- In the Clerk dashboard, configure the `user.created` webhook with the deployed `/api/webhooks/clerk` URL. Set `CLERK_WEBHOOK_SIGNING_SECRET` to the endpoint’s signing secret in the corresponding environment. The staff portal also registers signed-in users when webhook delivery is delayed.
- Render request-dependent authentication controls inside a Suspense boundary when Cache Components are enabled.

## shadcn/ui

- Use `bunx --bun shadcn@latest add <component>` with the Radix Nova configuration in `components.json`.
- Keep the existing CSS variables and theme rules in `src/app/globals.css`. Use semantic tokens in generated components and register installed primitives in `ui-registry.md`.

## Dotenvx

- Run `bun env:encrypt` to encrypt `.env` in place using `.env.keys` for local key storage.
- Run `bun env:decrypt` to restore plaintext in `.env` for local editing. This command requires the matching `.env.keys` file. Re-encrypt after editing.
- Keep `.env.keys` out of Git. `bun run dev`, `bun run build`, and `bun run start` use Dotenvx to load values in memory with Next.js environment file precedence.

## Neon and Drizzle

- Keep database access in the server-only modules under `src/db/`. The Drizzle client uses a Neon WebSocket pool for interactive transactions. Use Node.js with a built-in WebSocket implementation for the Next.js server runtime.
- Store the development connection string in the encrypted `.env` as `DATABASE_URL`. If the app uses a pooled connection, also set `DATABASE_URL_UNPOOLED` to the direct connection string for the same development database. Drizzle Kit uses it first.
- Run `bun run db:generate --name=<change>` after updating the schema. Review the SQL in `drizzle/`, then run `bun run db:migrate` against the development database. The baseline runs a simple query and initializes Drizzle's migration history.
