# Lykeion API

This is the independent API foundation. It is intentionally separate from the existing web app and does not connect to the production database.

## Local test

Requires Node.js 22 or later:

```bash
cd api
npm test
```

## Current endpoint

- `GET /health`: returns a small JSON health response.
- Other paths return JSON 404.
- Non-GET requests to `/health` return JSON 405.

## PostgreSQL configuration foundation

The API includes a database URL validator in `src/config.js`.

- `DATABASE_URL` may be omitted while the API is in database-free mode.
- When present, it must be a PostgreSQL URL with a host, credentials, and database name.
- Invalid values fail closed.
- The validator does not connect to the database and never logs the secret.
- No database driver or production connection is configured yet.

See [the independent PostgreSQL migration foundation](../docs/postgresql-migration-foundation.md) for schema, security, and data-preservation rules.

## Safety

- No database connection is made.
- No credentials or secrets are required for tests.
- No existing Supabase or GitHub Pages configuration is changed.
- Authentication, database access, CORS policy, and write endpoints will be added only after their security model and tests are defined.

The Worker can later be deployed to Cloudflare after the owner connects an account and explicitly approves deployment settings. Nothing in this change deploys a service or incurs charges.
