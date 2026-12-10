# Library documentation

## Clerk

- Follow the [Clerk Next.js App Router quickstart](https://clerk.com/docs/nextjs/getting-started/quickstart) and the bundled Next.js documentation for Proxy and Cache Components.
- Keep the Clerk secret key and webhook signing secret in local or deployment environment variables. Use only the publishable key on the client.
- Clerk handles identity and sessions. Application roles, account status, and branch permissions are enforced on the server using Neon, as described in [architecture.md](architecture.md).
- Render request-dependent authentication controls inside a Suspense boundary when Cache Components are enabled.

## Dotenvx

- Run `bun env:encrypt` to encrypt `.env` in place using `.env.keys` for local key storage.
- Run `bun env:decrypt` to restore plaintext in `.env` for local editing. This command requires the matching `.env.keys` file. Re-encrypt after editing.
- Keep `.env.keys` out of Git. `bun run dev`, `bun run build`, and `bun run start` use Dotenvx to load values in memory with Next.js environment file precedence.
