# Lykeion API

This is the independent API foundation. It is intentionally separate from the existing web app and does not connect to the production database yet.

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

## Safety

- No database connection is configured.
- No credentials or secrets are required.
- No existing Supabase or GitHub Pages configuration is changed.
- Database access, authentication, CORS policy, and write endpoints will be added only after their security model and tests are defined.

The Worker can later be deployed to Cloudflare after the owner connects an account and explicitly approves deployment settings. Nothing in this change deploys a service or incurs charges.
