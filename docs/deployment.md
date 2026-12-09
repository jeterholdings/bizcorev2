# Vercel delivery

This repository uses the Vercel account admin@americastaxdr.com and the Jeter Holdings team. The older `bizcore` project belongs to a different repository and is preserved.

| Git branch | Vercel project | App environment | Database |
| --- | --- | --- | --- |
| `staging` | `bizcorev2-staging` | `APP_ENV=staging` | `bizcorev2-staging-db` |
| `main` | `bizcorev2` | `APP_ENV=production` | `bizcorev2-production-db` |

Each project uses Vercel's production slot for its own persistent URL. This does not make the staging application a production environment: the databases, encryption keys, passwords, and `APP_ENV` differ. Other Git branches do not receive database credentials. Their builds are ignored. A non-sensitive `BIZCORE_DEPLOY_ENABLED=true` flag exists only in each project’s production slot; the Ignored Build Step is `[ "$BIZCORE_DEPLOY_ENABLED" != "true" ]`. No system-variable exposure is required.

Vercel's Git integration deploys pushes to each project's configured branch. `npm run vercel-build` verifies environment configuration, generates Prisma Client, typechecks, applies committed migrations, seeds only staging when explicitly enabled, and builds Next.js. Migrations use `DIRECT_URL` or the Neon-provided `DATABASE_URL_UNPOOLED` to avoid transaction-pool advisory-lock leaks; application traffic uses pooled `DATABASE_URL`. No database reset or destructive push is used. Failed builds are not promoted. Database migrations are not automatically rolled back with an application rollback; use compatible migrations and restore from provider backups when necessary.

GitHub Actions verifies pushes and pull requests for both branches using PostgreSQL 18. It applies migrations to an empty database, seeds test identities, builds the app, and runs the API, business isolation, ATD contract, and rendered interface tests. Vercel deployment and GitHub CI run independently; review CI before merging staging into main. Do not treat a green Vercel build as proof that all acceptance tests passed.

## Staging

The idempotent seed creates the same seven testing identities and reference businesses as local development. It does not clone local sessions, operational records, private evidence, or external integration tokens. A fresh generated password is stored outside Git in `.local/deploy/access.md`. Vercel authentication protects staging. Keep `SEED_STAGING=true` only while these accounts are needed; seeding does not reset existing passwords.

When `SEED_STAGING=true`, the sign-in page offers one-click access to the seven test accounts through the server's `SEED_PASSWORD`. The shortcuts are available to visitors who can already open the staging deployment. An account's shortcut stops working if its password changes. Production requires regular sign-in.

## Production

Production does not run the testing seed. Provision the initial owner once using `npm run db:bootstrap` with its own production `DATABASE_URL`, `BOOTSTRAP_EMAIL`, and a strong `BOOTSTRAP_PASSWORD`. The bootstrap refuses to replace an existing account's credentials. It creates an owner and one workspace; additional businesses and users are managed in the application. Credentials must never be committed.

Private evidence bytes persist in PostgreSQL and retain case authorization on every download. The 3 MB per-file cap fits the Vercel function request limit. Historical files in local `.local/uploads` are not transferred by the seed.

`GET /api/health` verifies database reachability without returning database identifiers or credentials. ATD tokens are not copied between local, staging, and production. Connect the intended environment explicitly after deployment. Other providers remain unconfigured until their credentials and scopes are supplied.

Promote code by merging tested `staging` into `main`; never promote a staging deployment artifact with its staging environment variables or database. Keep database backups and the environment's ATD encryption key in secure storage.
