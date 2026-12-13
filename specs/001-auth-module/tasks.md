# Tasks: Authentication Module

**Input**: Design documents from `/specs/001-auth-module/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/auth.openapi.yaml`

**Tests**: Included because the project constitution requires test-first coverage for non-trivial behavior and calls out auth-specific regression tests.

**Organization**: Tasks are grouped by the five user stories in `spec.md`. P1 stories precede P2 stories.

## Phase 1: Setup

**Purpose**: Add only dependencies and configuration groundwork needed by the planned feature.

- [X] T001 Add `passport-github2`, `cookie-parser`, and their TypeScript types to `nestjs-ecommerce-api/package.json` and update `nestjs-ecommerce-api/package-lock.json`
- [X] T002 Add placeholders and descriptions for JWT secrets, access/refresh TTLs, Google/GitHub OAuth credentials and callback URLs, and frontend redirect origin in `nestjs-ecommerce-api/.env.example`

## Phase 2: Foundational

**Purpose**: Complete shared persistence, runtime configuration, session infrastructure, and authorization foundations before story implementation.

- [X] T003 Add the `Account` model and `ProviderIdentity` model, role/provider enums, normalized unique email, provider/providerId uniqueness, nullable password hash, active status, profile fields, and timestamps to `nestjs-ecommerce-api/prisma/schema.prisma`
- [X] T004 Add validated auth configuration for JWT secrets, TTLs, provider credentials, callback URLs, and frontend origin in `nestjs-ecommerce-api/src/config/auth.config.ts`
- [X] T005 Add Prisma service/module lifecycle and export the shared Prisma client in `nestjs-ecommerce-api/src/infrastructure/prisma/prisma.service.ts` and `nestjs-ecommerce-api/src/infrastructure/prisma/prisma.module.ts`
- [X] T006 Add a shared Redis service/module with lifecycle management and namespaced access for refresh and blacklist keys in `nestjs-ecommerce-api/src/infrastructure/redis/redis.service.ts` and `nestjs-ecommerce-api/src/infrastructure/redis/redis.module.ts`
- [X] T007 Configure `/api/v1`, global DTO validation with `whitelist`, `transform`, and `forbidNonWhitelisted`, Helmet, Swagger Auth tag/Bearer scheme, validated credentialed CORS, and cookie parsing in `nestjs-ecommerce-api/src/main.ts`
- [X] T008 Add reusable `@Public`, `@Roles`, and `@CurrentUser` decorators in `nestjs-ecommerce-api/src/common/decorators/public.decorator.ts`, `nestjs-ecommerce-api/src/common/decorators/roles.decorator.ts`, and `nestjs-ecommerce-api/src/common/decorators/current-user.decorator.ts`
- [X] T009 Add JWT access-token strategy and guard with blacklist lookup, active-account lookup, and public-route bypass in `nestjs-ecommerce-api/src/modules/auth/strategies/jwt.strategy.ts` and `nestjs-ecommerce-api/src/common/guards/jwt-auth.guard.ts`
- [X] T010 Add role authorization guard using account role metadata in `nestjs-ecommerce-api/src/common/guards/roles.guard.ts`
- [X] T011 Add AuthModule registration for Prisma, Redis, JWT, strategies, and exported auth providers in `nestjs-ecommerce-api/src/modules/auth/auth.module.ts` and `nestjs-ecommerce-api/src/app.module.ts`

**Checkpoint**: Shared account storage, validated config, Redis/Prisma access, API validation, JWT authentication, and role metadata are ready.

## Phase 3: User Story 1 - Register and sign in with email and password (Priority: P1) 🎯 MVP

**Goal**: Customers can register with a unique email and sign in with valid local credentials.

**Independent Test**: Register a unique email, confirm the account has USER/LOCAL defaults and no returned password, then sign in and verify invalid credentials and inactive accounts are rejected.

### Tests for User Story 1

- [X] T012 [P] [US1] Add service tests for normalized-email uniqueness, role/provider defaults, password hashing, successful login, OAuth-only account denial, inactive-account denial, and uniform account-discovery errors in `nestjs-ecommerce-api/src/modules/auth/auth.service.spec.ts`
- [X] T013 [P] [US1] Add e2e tests for registration/login success, duplicate case-insensitive email, unexpected role fields, invalid credentials, inactive users, and non-disclosing account-discovery errors in `nestjs-ecommerce-api/test/auth.e2e-spec.ts`

### Implementation for User Story 1

- [X] T014 [P] [US1] Add registration and login DTOs with email, password, and full-name validation in `nestjs-ecommerce-api/src/modules/auth/dto/register.dto.ts` and `nestjs-ecommerce-api/src/modules/auth/dto/login.dto.ts`
- [X] T015 [US1] Implement email normalization, duplicate handling, bcrypt password hashing, safe account response shaping, and credential verification in `nestjs-ecommerce-api/src/modules/auth/auth.service.ts`
- [X] T016 [US1] Add public register and login endpoints with documented request/response shapes in `nestjs-ecommerce-api/src/modules/auth/auth.controller.ts`
- [X] T017 [US1] Issue 15-minute access credentials with unique JWT IDs and 7-day refresh credentials after successful local login, create the Redis refresh-session key, set the HttpOnly Secure refresh cookie, and return only the access credential in the response body in `nestjs-ecommerce-api/src/modules/auth/auth.service.ts`

**Checkpoint**: Local registration and login pass their independent unit and e2e scenarios.

## Phase 4: User Story 3 - Maintain a session securely (Priority: P1)

**Goal**: Valid refresh credentials rotate, while expired, altered, revoked, or replayed credentials are rejected and replay revokes all refresh sessions for the account.

**Independent Test**: Sign in, refresh once, verify the prior refresh credential cannot refresh again and the replacement can; replay the consumed credential and verify every account refresh session is revoked.

### Tests for User Story 3

- [X] T018 [P] [US3] Add refresh rotation, invalid/expired token, concurrent replay, all-session revocation, inactive-account refresh rejection, and measured refresh latency tests in `nestjs-ecommerce-api/src/modules/auth/auth.service.spec.ts`
- [X] T019 [P] [US3] Add e2e coverage for refresh-cookie parsing, rotation, rejection, replay-triggered revocation, and latency assertions that at least 99 percent of normal refresh attempts complete within 10 seconds in `nestjs-ecommerce-api/test/auth.e2e-spec.ts`

### Implementation for User Story 3

- [X] T020 [P] [US3] Add refresh-cookie options and refresh request contract definitions in `nestjs-ecommerce-api/src/modules/auth/auth.constants.ts` and `nestjs-ecommerce-api/src/modules/auth/dto/refresh.dto.ts`
- [X] T021 [US3] Implement refresh JWT verification, Redis session-key and `refresh_sessions:<userId>` index validation, active-account verification, atomic Lua consume-and-replace rotation, and replay-triggered revocation of all indexed user refresh keys in `nestjs-ecommerce-api/src/modules/auth/auth.service.ts`
- [X] T022 [US3] Add the refresh endpoint that reads the HttpOnly Secure refresh cookie, issues a new access credential, and replaces the cookie in `nestjs-ecommerce-api/src/modules/auth/auth.controller.ts`
- [X] T023 [US3] Configure `cookie-parser`, refresh cookies with HttpOnly, Secure, `SameSite=None`, `Path=/api/v1/auth`, no explicit Domain, and credentialed CORS for the validated frontend origin in `nestjs-ecommerce-api/src/main.ts`

**Checkpoint**: Refresh rotation and replay revocation pass independently of OAuth provider login.

## Phase 5: User Story 4 - Sign out and revoke the current session (Priority: P1)

**Goal**: Signing out removes the current refresh session and denies the current access credential until its natural expiry.

**Independent Test**: Sign in, sign out, then verify the refresh cookie cannot renew and the access JWT is denied by the guard.

### Tests for User Story 4

- [X] T024 [P] [US4] Add logout tests for refresh-session deletion, blacklist TTL calculation, and rejection of blacklisted access JWTs in `nestjs-ecommerce-api/src/modules/auth/auth.service.spec.ts`
- [X] T025 [P] [US4] Add e2e coverage proving logout clears the refresh cookie and blocks subsequent protected use of the access token, plus deactivation coverage proving existing access and refresh credentials are rejected in `nestjs-ecommerce-api/test/auth.e2e-spec.ts`

### Implementation for User Story 4

- [X] T026 [US4] Verify the access JWT and refresh cookie, delete only the matching current refresh key and account-session index member, and insert `blacklist:<jti>` with TTL equal to remaining access lifetime in `nestjs-ecommerce-api/src/modules/auth/auth.service.ts`
- [X] T027 [US4] Add authenticated logout endpoint that clears the refresh cookie with matching HttpOnly, Secure, `SameSite=None`, `Path=/api/v1/auth`, and no explicit Domain attributes, then returns the documented no-content response in `nestjs-ecommerce-api/src/modules/auth/auth.controller.ts`
- [X] T028 [US4] Enforce blacklist lookup failure handling and deny every blacklisted access token in `nestjs-ecommerce-api/src/modules/auth/strategies/jwt.strategy.ts`

**Checkpoint**: Current-session logout revokes both refresh and access credentials; other device refresh sessions remain usable.

## Phase 6: User Story 2 - Sign in with Google or GitHub (Priority: P2)

**Goal**: Verified Google/GitHub identities can create accounts or link to a local account, while inactive or unverified identities are denied.

**Independent Test**: Complete Google and GitHub callback flows for new, linked, unverified, and inactive identities; verify redirect contains no credentials and refresh is set only by cookie.

### Tests for User Story 2

- [X] T029 [P] [US2] Add OAuth profile-mapping, verified-email linking, provider identity uniqueness, multiple-provider identity handling, inactive-account tests, and Prisma transaction behavior tests in `nestjs-ecommerce-api/src/modules/auth/auth.service.spec.ts`
- [X] T030 [P] [US2] Add e2e tests for Google/GitHub callback success, cancellation/failure, cookie transport, credential-free redirects, and immediate refresh-cookie exchange for an access credential in `nestjs-ecommerce-api/test/auth.e2e-spec.ts`

### Implementation for User Story 2

- [X] T031 [P] [US2] Add Google and GitHub Passport strategies that require verified email and map provider profile identifiers in `nestjs-ecommerce-api/src/modules/auth/strategies/google.strategy.ts` and `nestjs-ecommerce-api/src/modules/auth/strategies/github.strategy.ts`
- [X] T032 [US2] Implement ProviderIdentity lookup and linking, verified normalized-email linking, default USER account creation, safe support for multiple provider identities, inactive-account denial, and Prisma transactions for account/provider writes in `nestjs-ecommerce-api/src/modules/auth/auth.service.ts`
- [X] T033 [US2] Add public provider start and callback endpoints that issue the 7-day refresh session in Redis, set the HttpOnly Secure refresh cookie, redirect to the configured frontend origin without credentials, and let the frontend obtain the 15-minute access credential through the refresh endpoint in `nestjs-ecommerce-api/src/modules/auth/auth.controller.ts`
- [X] T034 [US2] Document provider callback URLs and Google/GitHub configuration variables in `nestjs-ecommerce-api/.env.example`

**Checkpoint**: Both external providers complete sign-in and safe account linking independently of local password login.

## Phase 7: User Story 5 - Enforce public, user, and administrator access (Priority: P2)

**Goal**: Anonymous users access only public auth flows, USER accounts cannot access administrator-only routes, and ADMIN accounts are accepted where explicitly authorized.

**Independent Test**: Exercise public, authenticated, USER-only, and ADMIN-only route metadata with anonymous, USER, and ADMIN sessions and verify unauthorized access is consistently denied.

### Tests for User Story 5

- [X] T035 [P] [US5] Add guard tests for public bypass, missing/invalid JWT, USER denial, ADMIN authorization, and latency assertions that at least 95 percent of protected decisions complete within 10 milliseconds in `nestjs-ecommerce-api/src/common/guards/roles.guard.spec.ts` and `nestjs-ecommerce-api/src/common/guards/jwt-auth.guard.spec.ts`
- [X] T036 [P] [US5] Add e2e coverage for anonymous, USER, and ADMIN access outcomes on protected test routes in `nestjs-ecommerce-api/test/auth.e2e-spec.ts`

### Implementation for User Story 5

- [X] T037 [US5] Apply explicit public metadata to registration, login, refresh, and OAuth routes and authenticated metadata to logout in `nestjs-ecommerce-api/src/modules/auth/auth.controller.ts`
- [X] T038 [US5] Wire JWT and role guards consistently for protected application routes without changing public-route behavior in `nestjs-ecommerce-api/src/app.module.ts`
- [X] T039 [US5] Ensure controller and DTO Swagger metadata accurately documents public/authenticated status, role constraints, Bearer access, and cookie refresh behavior in `nestjs-ecommerce-api/src/modules/auth/auth.controller.ts`

**Checkpoint**: Auth flow access levels and role restriction pass independent guard and e2e checks.

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Validate the complete feature, operational configuration, and contract consistency.

- [ ] T040 [P] Align the OpenAPI contract with implemented status codes, response bodies, refresh cookie, OAuth redirects, validation errors, and bearer/cookie security schemes in `specs/001-auth-module/contracts/auth.openapi.yaml`
- [ ] T041 Verify structured logs omit passwords and tokens while recording authentication failures and security revocations in `nestjs-ecommerce-api/src/modules/auth/auth.service.ts`
- [ ] T042 Run Prisma schema validation, `prisma db push`, and client generation for `nestjs-ecommerce-api/prisma/schema.prisma`; verify MongoDB replica set `rs0` is reachable
- [ ] T043 Run auth unit and e2e tests, full build, and the scenarios in `specs/001-auth-module/quickstart.md`
- [ ] T044 [P] Aggregate and report the T018/T019 refresh latency results and T035/T036 protected-decision latency results in the auth test/validation report

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies; T001 and T002 may run in parallel.
- **Foundational (Phase 2)**: Depends on Setup. T003–T010 establish shared prerequisites; T011 wires the completed providers and guards.
- **User Stories (Phase 3+)**: Depend on the foundational checkpoint. Complete each story's tests before its implementation.
- **Polish (Phase 8)**: Depends on all selected stories.

### User Story Dependencies

- **US1 (P1)**: Starts after Foundation; provides local user registration and credential-based access.
- **US3 (P1)**: Starts after Foundation; relies on JWT issuance from US1 but refresh rotation can be implemented and tested with seeded accounts.
- **US4 (P1)**: Starts after Foundation and US3 session-key conventions; access blacklist also depends on the foundational JWT guard.
- **US2 (P2)**: Starts after Foundation; provider sign-in can be tested independently with seeded users and does not require the local registration endpoint.
- **US5 (P2)**: Starts after Foundation; depends on JWT strategy and role metadata, and can be tested with seeded USER/ADMIN identities.

### Within Each User Story

- Write and run the story tests before implementation, as required by the project constitution.
- Complete DTO/provider/config definitions before the service logic that consumes them.
- Complete service behavior before exposing or changing controller endpoints.
- Do not merge a story until its independent test criteria pass.

### Parallel Opportunities

- Setup tasks T001 and T002 are independent.
- Foundational schema T003, configuration T004, and shared Prisma/Redis services T005–T006 can be developed on separate files; API bootstrap T007 can proceed separately, then T011 wires them together.
- For each story, separate service and e2e test files (T012–T013, T018–T019, T024–T025, T029–T030, T035–T036) may be authored in parallel before implementation.
- Google and GitHub strategy files in T031 are independent.
- After Foundation, US1, US2, and US5 can be parallelized if shared-file edits to `auth.service.ts`, `auth.controller.ts`, and `auth.e2e-spec.ts` are coordinated. US3 and US4 should follow the refresh/session dependencies described above.

## Parallel Examples

### User Story 1

```text
Task: T012 Add auth service unit tests in nestjs-ecommerce-api/src/modules/auth/auth.service.spec.ts
Task: T013 Add registration/login e2e tests in nestjs-ecommerce-api/test/auth.e2e-spec.ts
Task: T014 Add registration and login DTOs in nestjs-ecommerce-api/src/modules/auth/dto/
```

### User Story 2

```text
Task: T029 Add OAuth service behavior tests in nestjs-ecommerce-api/src/modules/auth/auth.service.spec.ts
Task: T030 Add OAuth callback e2e tests in nestjs-ecommerce-api/test/auth.e2e-spec.ts
Task: T031 Add Google/GitHub strategy files in nestjs-ecommerce-api/src/modules/auth/strategies/
```

### User Story 5

```text
Task: T035 Add JWT and role guard unit tests in nestjs-ecommerce-api/src/common/guards/
Task: T036 Add role access e2e scenarios in nestjs-ecommerce-api/test/auth.e2e-spec.ts
```

## Implementation Strategy

### MVP First (User Story 1)

1. Complete Setup and Foundational phases.
2. Implement US1 registration and login, with test-first coverage.
3. Validate registration, duplicate handling, password security, and login independently.
4. Deliver this as the first usable increment; then add refresh/logout before external providers.

### Incremental Delivery

1. Foundation → US1 local registration/login.
2. US3 refresh rotation → US4 logout and revocation.
3. US2 provider login/linking.
4. US5 explicit role enforcement.
5. Polish and run full quickstart validation.

## Notes

- Every task uses the required checkbox, sequential ID, optional `[P]`, story label for story phases, and an exact repository file path.
- `[P]` appears only where work can be done without editing the same file or depending on incomplete work.
- Authentication endpoints remain under `/api/v1/auth`; credentials are never included in OAuth redirect URLs.
