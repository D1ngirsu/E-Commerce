# Implementation Plan: Category Management

**Branch**: `004-category-management` | **Date**: 2026-12-19 | **Spec**: [spec.md](spec.md)

## Summary

Implement the Categories module as a NestJS public/administrator API for a multi-level category hierarchy. The design will use Prisma/MongoDB for category persistence, Redis for the category-tree cache, and existing project guards for administrator authorization. Mutation flows must preserve hierarchy integrity, slug uniqueness, delete constraints, concurrent-conflict rejection, old-slug redirects, and automatic creation-order sibling presentation.

## Technical Context

**Language/Version**: TypeScript on NestJS 11

**Primary Dependencies**: NestJS 11, Prisma 6, Prisma MongoDB client, ioredis, class-validator/class-transformer, Swagger

**Storage**: MongoDB via Prisma; Redis category-tree cache

**Testing**: Jest unit/integration tests and existing NestJS end-to-end Jest setup

**Target Platform**: NestJS HTTP API service

**Project Type**: Backend service in a modular monolith

**Performance Goals**: In the benchmark defined in `quickstart.md`—1,000 categories, at least 5 hierarchy levels, 20 concurrent virtual users for 5 minutes—at least 95% of `GET /api/v1/categories` requests SHALL complete under 2 seconds; mutations refresh public navigation within 60 seconds.

**Constraints**: `/api/v1` global prefix, global validation, Swagger, existing auth/role guards, Redis cache key `categories:tree`, a maximum source/cache TTL of 60 seconds, mutation invalidation, and no orphan categories or circular parent relationships.

**Scale/Scope**: Initial category catalog; hierarchy depth unspecified, so design must avoid fixed-depth assumptions and must not rely on recursive aggregation only for correctness.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- [x] Feature respects modular-monolith boundaries and shared/common/infrastructure layers.
- [x] Persistence uses Prisma/MongoDB; Prisma transactions are used if a mutation must atomically coordinate multiple writes.
- [x] Existing JWT and role guards are used for protected administrator operations.
- [x] Redis category cache behavior follows the documented key and TTL semantics.
- [x] API routes use `/api/v1`, DTO validation, Swagger, existing interceptors, and exception filters.
- [x] Unit, integration, and end-to-end tests are planned before implementation.
- [x] Docker, environment validation, logging, and operational dependencies remain sound.
- [x] No unresolved constitution exception; concurrent conflict handling and cache consistency are feature requirements rather than exceptions.

Test evidence SHALL follow Constitution VI: add and execute failing tests before implementation, cover unit/integration/e2e layers affected by the change, and run `npm run test`, `npm run test:e2e`, and `npm run build` before completion. Concurrency SHALL use `If-Match: "<updatedAt>"` for update/delete operations; stale or missing tokens SHALL produce HTTP 409. Cache correctness SHALL not rely solely on TTL: successful mutations SHALL invalidate `categories:tree`, and the 60-second TTL SHALL be the maximum fallback/staleness bound.

## Project Structure

### Documentation (this feature)

```text
specs/004-category-management/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── categories.openapi.yaml
├── spec.md
└── tasks.md
```

### Source Code (repository root)

```text
nestjs-ecommerce-api/
├── prisma/
│   └── schema.prisma
├── src/
│   ├── common/
│   ├── infrastructure/
│   │   ├── prisma/
│   │   └── redis/
│   └── modules/
│       └── categories/
│           ├── dto/
│           ├── categories.controller.ts
│           ├── categories.module.ts
│           └── categories.service.ts
└── test/
```

**Structure Decision**: Implement in `nestjs-ecommerce-api/src/modules/categories/`, with Prisma and Redis integration through existing infrastructure modules. Category DTOs and tests stay in or beside the module following repository conventions.

## Complexity Tracking

No constitution violations requiring justification.

## Post-Design Constitution Re-check

- [x] Modular boundaries remain intact; Categories stays in its module and uses existing infrastructure.
- [x] Prisma/MongoDB and Redis responsibilities are represented in the design; atomic multi-record mutations are planned where required.
- [x] Existing JWT/role authorization remains applicable.
- [x] Category cache key and 60-second maximum fallback TTL remain consistent with mutation invalidation and refresh requirements.
- [x] API contract, DTO validation, Swagger, and existing response conventions are planned.
- [x] Unit, integration, and end-to-end evidence is identified.
- [x] Docker and environment dependencies are unchanged and included in validation.

## Agent Context

No Spec Kit agent-context update script is present in `.specify/scripts/powershell/` in this repository, so an automated context update could not be run. The repository design artifacts above capture the active TypeScript/NestJS/Prisma/Redis context for downstream planning.
