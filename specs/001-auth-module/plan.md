# Implementation Plan: Authentication Module

**Branch**: `001-auth-module` | **Date**: 2026-11-28 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-auth-module/spec.md`

## Summary

Implement NestJS authentication for local email/password and Google/GitHub OAuth2, with Redis-backed refresh rotation and access-token blacklisting. The design keeps access credentials in frontend memory and refresh credentials in HttpOnly, Secure cookies. Account, credential, and provider state will be persisted through Prisma/MongoDB.

## Technical Context

**Language/Version**: TypeScript 5.7, NestJS 11

**Primary Dependencies**: NestJS Passport/JWT, Passport Google OAuth2, bcrypt, Prisma 6, ioredis, class-validator, Swagger

**Storage**: MongoDB 7 via Prisma; Redis 7 for sessions and revocation

**Testing**: Jest unit tests and Supertest end-to-end tests

**Target Platform**: Dockerized backend API

**Project Type**: Single modular-monolith backend

**Performance Goals**: Redis authorization checks in under 10 ms in at least 95% of protected requests

**Constraints**: Access tokens expire in 15 minutes; refresh tokens expire in 7 days; `/api/v1`; global whitelist and forbidNonWhitelisted validation

**Cookie and CORS Policy**: Refresh cookies are host-only, HttpOnly, Secure, use `SameSite=None`, and are scoped to `/api/v1/auth`. CORS allows only the validated frontend origin and permits credentials.

**Scale/Scope**: USER and ADMIN accounts; local and OAuth2 identities; one-device logout isolation

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- [x] Feature respects modular-monolith boundaries in `src/modules/auth`, `src/common`, and `src/infrastructure`.
- [x] Data access uses Prisma/MongoDB, normalized-email and provider-identity indexes, and the required MongoDB replica set `rs0`; account creation and provider linking use explicit Prisma transactions where multiple records are written.
- [x] Authentication and authorization use guards, Redis refresh rotation, and access-token revocation.
- [x] Redis auth keys use isolated namespaces and bounded TTLs.
- [x] API routes use `/api/v1`, DTO validation, Swagger, interceptors, and exception filters.
- [x] Unit, integration, and e2e tests are planned before implementation.
- [x] Docker and validated environment configuration remain required.
- [x] No constitution exception is required.

## Project Structure

### Documentation (this feature)

```text
specs/001-auth-module/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    └── auth.openapi.yaml
```

### Source Code (repository root)

```text
nestjs-ecommerce-api/
├── prisma/
│   └── schema.prisma
├── src/
│   ├── common/
│   │   ├── decorators/
│   │   └── guards/
│   ├── infrastructure/
│   │   ├── prisma/
│   │   └── redis/
│   └── modules/
│       └── auth/
│           ├── dto/
│           ├── strategies/
│           ├── auth.controller.ts
│           ├── auth.service.ts
│           └── auth.module.ts
└── test/
    └── auth.e2e-spec.ts
```

**Structure Decision**: Extend the existing NestJS modular-monolith backend only. Authentication implementation remains in `src/modules/auth`; guards/decorators remain in `src/common`; Prisma and Redis adapters remain in `src/infrastructure`.

## Complexity Tracking

No constitution violations require exceptions.
