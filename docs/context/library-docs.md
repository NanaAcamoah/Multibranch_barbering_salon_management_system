# Library documentation

## Clerk

- Follow the [Clerk Next.js App Router quickstart](https://clerk.com/docs/nextjs/getting-started/quickstart) and the bundled Next.js documentation for Proxy and Cache Components.
- Keep the Clerk secret key and webhook signing secret in local or deployment environment variables. Use only the publishable key on the client.
- Clerk handles identity and sessions. Application roles, account status, and branch permissions are enforced on the server using Neon, as described in [architecture.md](architecture.md).
- In the Clerk dashboard, configure the `user.created` webhook with the deployed `/api/webhooks/clerk` URL. Set `CLERK_WEBHOOK_SIGNING_SECRET` to the endpoint’s signing secret in the corresponding environment. The staff portal also registers signed-in users when webhook delivery is delayed.
- Render request-dependent authentication controls inside a Suspense boundary when Cache Components are enabled.
- For Staff ID sign-in, enable Username and Password under **User & authentication**. Allow username-only accounts by keeping email and phone optional, and keep the existing email sign-in method enabled. Allow hyphens in usernames and disable users changing their own usernames, since each directly enrolled worker uses their assigned ID. See [Clerk sign-in options](https://clerk.com/docs/guides/configure/auth-strategies/sign-up-sign-in-options).
- Keep Clerk **Access mode** set to **Open** for email signup. The app gives new email accounts pending status and reserves worker enrollment and activation codes for the Super Admin. See [Clerk access modes](https://clerk.com/docs/guides/secure/restricting-access#access-mode).

## shadcn/ui

- Use `bunx --bun shadcn@latest add <component>` with the Radix Nova configuration in `components.json`.
- Keep the existing CSS variables and theme rules in `src/app/globals.css`. Use semantic tokens in generated components and register installed primitives in `ui-registry.md`.

## Dotenvx

- Run `bun env:encrypt` to encrypt `.env` in place using `.env.keys` for local key storage.
- Run `bun env:decrypt` to restore plaintext in `.env` for local editing. This command requires the matching `.env.keys` file. Re-encrypt after editing.
- Keep `.env.keys` out of Git. `bun run dev`, `bun run build`, and `bun run start` use Dotenvx to load values in memory with Next.js environment file precedence.

## UploadThing

- Read the [UploadThing Next.js skill](../../.agents/skills/uploadthing-nextjs/SKILL.md) when working on uploads. Worker enrollment uses its server upload approach for admin tools. The Super Admin check runs before the upload, and UploadThing v7 uses `UPLOADTHING_TOKEN` and `generateSignedURL`. See the [v7 migration guide](https://docs.uploadthing.com/v7) and [server SDK reference](https://docs.uploadthing.com/api-reference/ut-api).
- UploadThing stores new worker photos with public-read access. Anyone with the direct file link can open the photo. See [UploadThing access controls](https://docs.uploadthing.com/concepts/regions-acl).
- Set `UPLOADTHING_TOKEN` in the encrypted local `.env` and in the deployment's server environment. Use the token from the appropriate UploadThing app and keep it server-only.
- Worker enrollment and editing send JPEG, PNG, or WebP images up to 5 MB to UploadThing using the server SDK. Next.js allows a 6 MB Server Action request to accommodate form overhead. A Vercel deployment needs the larger request payload setting to accept full-size files with this flow. Neon stores the file key, and the authorized worker detail page generates a URL valid for five minutes. See the [UploadThing server SDK](https://docs.uploadthing.com/api-reference/ut-api) and [Vercel request limits](https://vercel.com/docs/errors/function_payload_too_large).

## Neon and Drizzle

- Keep database access in the server-only modules under `src/db/`. The Drizzle client uses a Neon WebSocket pool for interactive transactions. Use Node.js with a built-in WebSocket implementation for the Next.js server runtime.
- Store the development connection string in the encrypted `.env` as `DATABASE_URL`. If the app uses a pooled connection, also set `DATABASE_URL_UNPOOLED` to the direct connection string for the same development database. Drizzle Kit uses it first.
- Run `bun run db:generate --name=<change>` after updating the schema. Review the SQL in `drizzle/`, then run `bun run db:migrate` against the development database. The baseline runs a simple query and initializes Drizzle's migration history.

## Pusher Channels

- Use the free Channels Sandbox. In [App Keys](https://dashboard.pusher.com/), map `app_id` and `secret` to the server-only `PUSHER_APP_ID` and `PUSHER_APP_SECRET`. Map `key` and `cluster` to `NEXT_PUBLIC_PUSHER_APP_KEY` and `NEXT_PUBLIC_PUSHER_APP_CLUSTER`. Use the same app for all four settings and separate development from production.
- Follow the Dotenvx steps above to edit local values. Restart the development server after changes. Configure the same variables for each deployment environment and rebuild when public values change.
- The `pusher-js` client posts to `/api/pusher/auth` for [private channel authorization](https://pusher.com/docs/channels/server_api/authorizing-users/). The server uses `pusher` to publish empty change signals after commit. Reads always recheck authorization.
- Visible tabs refresh every 15 seconds while unconfigured, disconnected or missing a subscription, and every five minutes when subscribed. Do not enable paid upgrades.

## Payroll exports

The owner approved `pdf-lib` and `exceljs` for Phase 9. Load both on the server in the payroll export handler after authorization. Use the local logo and the same approval data for print and PDF. The standard PDF font has limited character coverage. When a substitution is flagged, print the browser payslip to retain the original spelling. Supply spreadsheet text as strings and totals as calculated values. Store amounts above Excel's 15 significant digits as exact text.

## Geoapify

- Create a project in [Geoapify MyProjects](https://myprojects.geoapify.com/) and copy its key from **API Keys**. Set `GEOAPIFY_API_KEY` as a server-only environment variable. For Vercel, select Preview for test deployments and Production for the live site, then redeploy. Keep the key out of Git.
- The [Reverse Geocoding API](https://apidocs.geoapify.com/docs/geocoding/reverse-geocoding/) suggests an address, neighbourhood or town for new pins and unnamed pins in the branch directory and editor. Saving the name prevents repeated lookups for that pin. Keep the Geoapify and OpenStreetMap attribution visible. Manual names, branch creation and staff check-in work without a key.
