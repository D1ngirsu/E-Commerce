# Auth Validation Quickstart

## Prerequisites

- MongoDB replica set `rs0` reachable with Prisma.
- Redis reachable and password-protected outside local development.
- Google and GitHub OAuth2 callback configuration.
- Backend environment variables for JWT signing, frontend origin, provider credentials, database, and Redis.

## Start dependencies

```powershell
Set-Location C:\Users\Admin\Documents\CODIN\NESTJS\E-Commerce\nestjs-ecommerce-api
docker compose up -d
```

## Run validation

```powershell
npm run test
npm run test:e2e
npm run build
npx prisma db push
npx prisma generate
```

## Critical scenarios

1. Register a unique customer and verify the password is not exposed or persisted.
2. Sign in with valid credentials and receive short-lived access plus refresh session state.
3. Sign in with Google and GitHub; verify first-time creation and verified-email linking, credential-free frontend redirect, refresh-cookie exchange, and access storage in frontend memory.
4. Refresh once; verify the old refresh credential is consumed and the replacement works.
5. Submit a consumed refresh credential; verify all account refresh sessions are revoked.
6. Logout; verify the refresh credential is removed and the access credential's jti is denied.
7. Attempt customer and administrator-only routes with USER and ADMIN sessions.
8. Submit unexpected fields and verify validation rejects protected role changes.
9. Deactivate an account and verify existing access and refresh credentials stop working.
10. Measure normal refresh attempts and require 99% success within 10 seconds.
11. Measure protected JWT/role decisions and require at least 95% within 10 milliseconds.
12. Verify registration and login errors do not disclose whether an email is registered.

For contract details, see [contracts/auth.openapi.yaml](./contracts/auth.openapi.yaml).
