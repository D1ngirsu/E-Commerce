# Tasks: Category Management

**Input**: Design documents from `specs/004-category-management/`

**Prerequisites**: plan.md (required), spec.md (required), research.md, data-model.md, contracts/categories.openapi.yaml, quickstart.md

**Tests**: Constitution VI requires test coverage for feature behavior; tests are included and must fail before implementation.

**Organization**: Tasks are grouped by user story to support independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (for example, US1, US2, US3)
- Every task description includes an exact file path.

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Prepare the Categories module and shared persistence/cache wiring.

- [ ] T001 Create the Categories module structure in `nestjs-ecommerce-api/src/modules/categories/` and DTO directory.
- [ ] T002 [P] Add Categories exports/import wiring in `nestjs-ecommerce-api/src/modules/categories/categories.module.ts` and `nestjs-ecommerce-api/src/app.module.ts`.
- [ ] T003 [P] Confirm Redis category cache access and environment configuration in `nestjs-ecommerce-api/src/infrastructure/redis/redis.service.ts` and `nestjs-ecommerce-api/.env.example`.
- [ ] T004 [P] Confirm Prisma/MongoDB infrastructure and replica-set setup in `nestjs-ecommerce-api/src/infrastructure/prisma/` and `nestjs-ecommerce-api/docker-compose.yml`.

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core data and module contracts that block every user story.

**CRITICAL**: No user story implementation starts until this phase is complete.

- [ ] T005 Add Category, CategorySlugAlias, and required self/product relations to `nestjs-ecommerce-api/prisma/schema.prisma`.
- [ ] T006 Add unique slug and alias constraints/indexes in `nestjs-ecommerce-api/prisma/schema.prisma`.
- [ ] T007 Run `prisma db push` and `prisma generate` for `nestjs-ecommerce-api/prisma/schema.prisma`, verify MongoDB replica-set connectivity, and confirm the generated Prisma client.
- [ ] T008 [P] Create shared Category DTO base/response types in `nestjs-ecommerce-api/src/modules/categories/dto/category.dto.ts`.
- [ ] T009 [P] Create Categories controller shell and route guards in `nestjs-ecommerce-api/src/modules/categories/categories.controller.ts`.
- [ ] T010 [P] Create Categories service shell and Prisma/Redis dependencies in `nestjs-ecommerce-api/src/modules/categories/categories.service.ts`.
- [ ] T011 Add reusable category conflict/not-found/constraint errors to `nestjs-ecommerce-api/src/modules/categories/categories.service.ts`.
- [ ] T012 [P] Add Categories unit and e2e test scaffolding in `nestjs-ecommerce-api/src/modules/categories/categories.service.spec.ts` and `nestjs-ecommerce-api/test/categories.e2e-spec.ts`.

**Checkpoint**: Foundation ready; user-story work may proceed.

## Phase 3: User Story 1 - Browse the Category Hierarchy (Priority: P1) MVP

**Goal**: Public guests and customers can retrieve a nested, cached category tree in automatic creation order.

**Independent Test**: Call the public hierarchy endpoint for a populated, empty, and cache-hit catalog and verify nested roots/descendants and sibling order.

### Tests for User Story 1

- [ ] T013 [P] [US1] Add failing public tree contract tests for `GET /api/v1/categories` in `nestjs-ecommerce-api/test/categories.e2e-spec.ts`.
- [ ] T014 [P] [US1] Add failing tree cache and empty-catalog unit tests in `nestjs-ecommerce-api/src/modules/categories/categories.service.spec.ts`.

### Implementation for User Story 1

- [ ] T015 [US1] Implement Redis cache read/write for `categories:tree` in `nestjs-ecommerce-api/src/modules/categories/categories.service.ts`.
- [ ] T016 [US1] Implement hierarchy assembly and automatic creation-order sibling sorting using the cache read/write foundation in `nestjs-ecommerce-api/src/modules/categories/categories.service.ts`.
- [ ] T017 [US1] Implement public `GET /categories` in `nestjs-ecommerce-api/src/modules/categories/categories.controller.ts`.
- [ ] T018 [US1] Add Swagger and public-route metadata for category tree browsing in `nestjs-ecommerce-api/src/modules/categories/categories.controller.ts`.

**Checkpoint**: User Story 1 is independently functional and testable.

## Phase 4: User Story 2 - View Category Details (Priority: P1)

**Goal**: Public guests and customers can retrieve category detail by slug, including parent/direct children and old-slug redirects.

**Independent Test**: Request a valid slug, unknown slug, root category, and renamed-category old slug.

### Tests for User Story 2

- [ ] T019 [P] [US2] Add failing slug-detail contract tests in `nestjs-ecommerce-api/test/categories.e2e-spec.ts`.
- [ ] T020 [P] [US2] Add failing old-slug redirect and not-found unit tests in `nestjs-ecommerce-api/src/modules/categories/categories.service.spec.ts`.

### Implementation for User Story 2

- [ ] T021 [P] [US2] Implement live-slug detail lookup and parent/direct-child projection in `nestjs-ecommerce-api/src/modules/categories/categories.service.ts`.
- [ ] T022 [US2] Implement old-slug alias lookup and redirect response in `nestjs-ecommerce-api/src/modules/categories/categories.service.ts`.
- [ ] T023 [US2] Implement public `GET /categories/:slug` in `nestjs-ecommerce-api/src/modules/categories/categories.controller.ts`.
- [ ] T024 [US2] Add Swagger responses for detail, redirect, and not-found cases in `nestjs-ecommerce-api/src/modules/categories/categories.controller.ts`.

**Checkpoint**: User Stories 1 and 2 are independently functional.

## Phase 5: User Story 3 - Maintain Categories (Priority: P1)

**Goal**: Administrators can safely create, update, move, and delete categories while preserving hierarchy integrity.

**Independent Test**: Create/update/delete categories and verify authorization, slug conflicts, cycle prevention, delete blockers, cache refresh, and concurrent-conflict rejection.

### Tests for User Story 3

- [ ] T025 [P] [US3] Add failing create/update/delete authorization and contract tests in `nestjs-ecommerce-api/test/categories.e2e-spec.ts`.
- [ ] T026 [P] [US3] Add failing slug, parent-cycle, delete-blocker, concurrent-conflict, and alias unit tests in `nestjs-ecommerce-api/src/modules/categories/categories.service.spec.ts`.

### Implementation for User Story 3

- [ ] T027 [P] [US3] Create create/update DTO validation in `nestjs-ecommerce-api/src/modules/categories/dto/create-category.dto.ts` and `nestjs-ecommerce-api/src/modules/categories/dto/update-category.dto.ts`.
- [ ] T028 [US3] Implement slug generation and live/alias slug conflict checks in `nestjs-ecommerce-api/src/modules/categories/categories.service.ts`.
- [ ] T029 [US3] Implement create, parent existence, and cache refresh in `nestjs-ecommerce-api/src/modules/categories/categories.service.ts`.
- [ ] T030 [US3] Implement update, descendant-cycle prevention, slug alias creation, and conflict rejection atomically with `prisma.$transaction()` using `If-Match: "<updatedAt>"` and HTTP 409 for stale/missing tokens in `nestjs-ecommerce-api/src/modules/categories/categories.service.ts`.
- [ ] T031 [US3] Implement delete blockers for direct children/product associations and eligible deletion with `If-Match: "<updatedAt>"` concurrency checks in `nestjs-ecommerce-api/src/modules/categories/categories.service.ts`.
- [ ] T032 [US3] Implement administrator `POST /categories`, `PATCH /categories/:id`, and `DELETE /categories/:id` routes, including `If-Match` update/delete headers and HTTP 200 delete payload `{ deleted, id }`, in `nestjs-ecommerce-api/src/modules/categories/categories.controller.ts`.
- [ ] T033 [US3] Add administrator Swagger/role metadata and mutation error responses in `nestjs-ecommerce-api/src/modules/categories/categories.controller.ts`.

**Checkpoint**: All three user stories are independently functional.

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Harden and validate the complete Categories feature.

- [ ] T034 [P] Document Category endpoints in `specs/004-category-management/contracts/categories.openapi.yaml` and verify it matches controller routes.
- [ ] T035 [P] Add cache failure and mutation observability/logging in `nestjs-ecommerce-api/src/modules/categories/categories.service.ts`.
- [ ] T036 [P] Add focused integrity and cache-failure tests in `nestjs-ecommerce-api/src/modules/categories/categories.service.spec.ts` and `nestjs-ecommerce-api/test/categories.e2e-spec.ts`.
- [ ] T037 Run Category quickstart validation in `specs/004-category-management/quickstart.md`.
- [ ] T038 Run `npm run test`, `npm run test:e2e`, and `npm run build` from `nestjs-ecommerce-api/`.
- [ ] T039 [P] Add and execute a normal-load benchmark for `GET /api/v1/categories`, verify at least 95% of requests complete under 2 seconds, and record load profile/runtime/environment in `nestjs-ecommerce-api/test/categories.e2e-spec.ts` and `specs/004-category-management/quickstart.md`.
- [ ] T039a [P] Implement and run the SC-001 benchmark harness for `GET /api/v1/categories` using `specs/004-category-management/quickstart.md` as the source of truth, with exact dataset, warm-up, concurrency, duration, and evidence fields encoded in `nestjs-ecommerce-api/test/categories.e2e-spec.ts` or an adjacent benchmark script.
- [ ] T040 [P] Execute the 20-participant category usability acceptance protocol in `specs/004-category-management/quickstart.md`, and record 19/20 first-attempt successes within 2 minutes.
- [ ] T041 [P] Add repeated category integrity tests for orphan references and concurrent update/delete conflicts in `nestjs-ecommerce-api/test/categories.e2e-spec.ts`.

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies.
- **Foundational (Phase 2)**: Depends on Setup and blocks all user stories.
- **User Stories (Phases 3-5)**: Depend on Foundational; can proceed in parallel once foundation is ready.
- **Polish (Phase 6)**: Depends on all target user stories.

### User Story Dependencies

- **US1 (P1)**: No dependency on US2/US3 after foundation.
- **US2 (P1)**: Uses Category persistence foundations; aliases are introduced for US3 rename behavior.
- **US3 (P1)**: Uses Category foundations and should invalidate tree behavior used by US1.

### Within Each User Story

- Tests fail before implementation.
- Models/schema foundations precede services.
- Services precede controllers.
- Core behavior precedes Swagger/integration polish.

## Parallel Execution Examples

### US1

- T013 contract tests and T014 cache/unit tests can run together.
- T015 cache implementation should complete before T016 hierarchy assembly because both modify `categories.service.ts`.

### US2

- T019 contract tests and T020 redirect/not-found tests can run together.
- T021 detail lookup and T022 alias lookup modify the same service file, so sequence T021 before T022.

### US3

- T025 authorization/contract tests and T026 integrity unit tests can run together.
- T027 create/update DTOs can run in parallel with T028 slug logic.

## Implementation Strategy

### MVP First (US1 Only)

1. Complete Setup and Foundational.
2. Complete US1 public hierarchy.
3. Stop and validate US1 independently before US2/US3.

### Incremental Delivery

1. Add US2 slug detail and redirects.
2. Add US3 administration and integrity.
3. Run polish and repository quality gates.

## Format Validation

All tasks use the required checkbox, sequential ID, optional `[P]` marker, and `[USn]` label in user-story phases. Every task includes an exact repository-relative path.
