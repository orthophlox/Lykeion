# Ex ArchivO API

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

## R2 public-data preview storage (disconnected foundation)

`src/r2-preview-storage.js` provides an internal create-only/read-and-verify adapter for the
existing [public-data SHA-256 manifest](../docs/cloudflare-web-deployment.md#sha-256-manifest-도구-로컬-검증만).
It is **not imported by the Worker entrypoint**, and the site's active Wrangler configurations
contain no R2 binding. Even a supplied binding is disabled unless
`R2_PREVIEW_ENABLED` is the exact string `true`.

The following is an illustrative **commented-out example only**, not an instruction to
create a bucket or connect a Cloudflare account. Never add it to an active deployment
configuration before separate approval:

```toml
# [vars]
# R2_PREVIEW_ENABLED = "true"
#
# [[r2_buckets]]
# binding = "R2_PUBLIC_DATA_PREVIEW"
# bucket_name = "lykeion-public-data-preview"
# remote = false
```

`npm test` exercises an in-memory R2 binding double using generated JSON/GZIP fixtures
and the existing manifest generator. The adapter checks the declared size and SHA-256
on both write and read, refuses overwrites with a conditional R2 put, and stores explicit
MIME metadata without HTTP gzip content encoding (the existing client decompresses it).
It currently accepts only safe relative `.json` and `.json.gz` keys and objects up to
25 MiB, with bounded in-memory buffering. PDF/XML/images, streaming or multipart
uploads, access authorization, any HTTP endpoints, and Supabase metadata integration
remain future steps. No operational files are uploaded, read, migrated or deleted.
A feature flag is not an authorization check; future endpoints must verify server-side
permissions before invoking storage and must not grant clients direct bucket access.

Official references: [R2 Workers API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/),
[R2 local development](https://developers.cloudflare.com/r2/local-development/).
