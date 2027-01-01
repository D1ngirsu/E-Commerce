# Tasks: Products Module

**Input**: Design documents from `specs/002-products-module/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/products.openapi.yaml`, and `quickstart.md`

**Working scope decision**: Use the shared Category ownership from module 004; isolated implementation may use only a temporary minimum Category fallback for existence validation. Products owns Product schema and removal checks; Orders owns Order/snapshot persistence and lifecycle APIs.

**Organization**: Tasks are grouped by user story. Project constitution requires tests before implementation for non-trivial behavior, so each story begins with focused failing tests.

## Format

- Every task uses `- [ ] Tnnn [P?] [USn?] action and repository-relative file path`.
- `[P]` is used only when the task can proceed independently on different files.
- User-story tasks include the matching `[US1]` through `[US4]` label.
- Setup, foundational, and polish tasks do not carry a user-story label.

## Phase 1: Setup

**Purpose**: Confirm the existing local services and test commands used by this feature.

- [ ] T001 Verify the development MongoDB replica set, Redis service, and existing test/build commands in `nestjs-ecommerce-api/docker-compose.yml` and `nestjs-ecommerce-api/package.json`

## Phase 2: Foundational

**Purpose**: Establish product persistence, optional authentication, and module wiring before story implementation.

**CRITICAL**: All foundational tasks must be complete before user-story implementation begins.

- [ ] T002 [P] Add failing MongoDB integration tests for unique product slugs and cross-product variant SKU indexes using raw Prisma Mongo commands in `nestjs-ecommerce-api/test/products.persistence.e2e-spec.ts`
- [ ] T003 [P] Add failing tests for anonymous and bearer-token handling on optional-auth routes in `nestjs-ecommerce-api/src/common/guards/jwt-auth.guard.spec.ts`
- [ ] T004 Implement the OptionalAuth decorator and optional-token behavior in `nestjs-ecommerce-api/src/common/decorators/optional-auth.decorator.ts` and `nestjs-ecommerce-api/src/common/guards/jwt-auth.guard.ts`
- [ ] T005 Create ProductsModule, import the shared InventoryModule, and register ProductsModule in the application in `nestjs-ecommerce-api/src/modules/products/products.module.ts` and `nestjs-ecommerce-api/src/app.module.ts`
- [ ] T006 Add Product, embedded ProductVariant, ProductSlugAlias, and `orderReferenceCount` schema/indexes; do not define Order or OrderItemSnapshot (owned by Orders), Category hierarchy, or CategorySlugAlias; if module 004 is unavailable, add only an isolated minimum Category existence-validation model, migrate/link it to module 004 when integrated, and never duplicate Category authority fields; validate, push, and generate the Prisma client in `nestjs-ecommerce-api/prisma/schema.prisma`

**Checkpoint**: Product data types, module wiring, and optional-auth behavior are ready.

## Phase 3: User Story 1 - Discover Products (Priority: P1) 🎯 MVP

**Goal**: Let guests and customers search/filter/sort/page through published products while administrators can also see unpublished products.

**Independent Test**: Seed published and unpublished products in multiple categories and price ranges; verify filters, case-insensitive search, pagination, sorting, default values, validation, and role-based visibility through `nestjs-ecommerce-api/test/products.e2e-spec.ts`.

### Tests for User Story 1

**Write these tests first and verify they fail before implementation.**

- [ ] T007 [P] [US1] Add failing unit tests for query normalization, inclusive base/variant price filtering, stable sorting, and pagination metadata in `nestjs-ecommerce-api/src/modules/products/products.service.spec.ts`
- [ ] T008 [P] [US1] Add failing e2e tests for guest/admin visibility, combined filters, defaults, empty pages, invalid queries, and invalid supplied tokens in `nestjs-ecommerce-api/test/products.e2e-spec.ts`

### Implementation for User Story 1

- [ ] T009 [US1] Implement list-query DTO validation, page/limit defaults, and sort/category/price/search fields in `nestjs-ecommerce-api/src/modules/products/dto/list-products.dto.ts`
- [ ] T010 [US1] Implement filtered product summaries, published visibility, stable sort order, pagination, and response metadata in `nestjs-ecommerce-api/src/modules/products/products.service.ts`
- [ ] T011 [US1] Implement optional-authenticated `GET /api/v1/products` and query handling in `nestjs-ecommerce-api/src/modules/products/products.controller.ts`
- [ ] T012 [US1] Document list parameters, sorting defaults, summary output, and 200/400/401 outcomes in `specs/002-products-module/contracts/products.openapi.yaml`
- [ ] T013 [US1] Run the focused list unit and e2e tests in `nestjs-ecommerce-api/src/modules/products/products.service.spec.ts` and `nestjs-ecommerce-api/test/products.e2e-spec.ts`

**Checkpoint**: US1 is independently testable and provides the recommended first MVP increment.

## Phase 4: User Story 2 - Inspect Product Details (Priority: P1)

**Goal**: Return product details by slug with category and variants, administrator visibility of unpublished products, and fresh cached results.

**Independent Test**: Request published, unpublished, and missing slugs as anonymous and administrator callers; verify cache hit, invalid-token rejection, Redis fallback, and post-mutation freshness in `nestjs-ecommerce-api/test/products.e2e-spec.ts`.

### Tests for User Story 2

**Write these tests first and verify they fail before implementation.**

- [ ] T014 [P] [US2] Add failing unit tests for detail lookup, cache hit/miss, malformed cache data, and Redis read/write failure behavior in `nestjs-ecommerce-api/src/modules/products/products.service.spec.ts`
- [ ] T015 [P] [US2] Add failing e2e tests for published detail, unpublished visibility, missing slugs, repeated cache-backed requests, and invalid tokens in `nestjs-ecommerce-api/test/products.e2e-spec.ts`

### Implementation for User Story 2

- [ ] T016 [US2] Implement detail-by-slug lookup with category and embedded variants in `nestjs-ecommerce-api/src/modules/products/products.service.ts`
- [ ] T017 [US2] Implement Redis cache-aside for `product:detail:<slug>` with a 600-second TTL, malformed-data handling, and observable failure fallback in `nestjs-ecommerce-api/src/modules/products/products.service.ts`
- [ ] T018 [US2] Implement optional-authenticated `GET /api/v1/products/{slug}` and administrator visibility in `nestjs-ecommerce-api/src/modules/products/products.controller.ts`
- [ ] T019 [US2] Document detail responses, optional bearer authentication, and 200/401/404 outcomes in `specs/002-products-module/contracts/products.openapi.yaml`
- [ ] T020 [US2] Run the focused detail unit and e2e tests in `nestjs-ecommerce-api/src/modules/products/products.service.spec.ts` and `nestjs-ecommerce-api/test/products.e2e-spec.ts`

**Checkpoint**: US1 and US2 provide the complete customer catalog read experience.

## Phase 5: User Story 3 - Create and Update Products (Priority: P2)

**Goal**: Let administrators create and patch products and variants with category, slug, SKU, field-validation, authorization, and cache guarantees.

**Independent Test**: Create a valid product, patch supplied fields, rename it, and verify uniqueness conflicts, invalid inputs, cache invalidation, and denial for non-admin callers in `nestjs-ecommerce-api/test/products.e2e-spec.ts`.

### Tests for User Story 3

**Write these tests first and verify they fail before implementation.**

- [ ] T021 [P] [US3] Add failing unit tests for slug generation, duplicate in-request SKUs, category checks, partial updates, unique-index error translation, and SKU/stock mutation rejection while an active reservation exists in `nestjs-ecommerce-api/src/modules/products/products.service.spec.ts`
- [ ] T022 [P] [US3] Add failing e2e tests for administrator create/update success, malformed variants, missing category, cache invalidation, unauthorized denial, and HTTP 409 when changing a SKU/stock with an active reservation in `nestjs-ecommerce-api/test/products.e2e-spec.ts`
- [ ] T023 [US3] Add failing alias tests before implementation for alias creation, live/alias slug collisions, former-slug redirect, alias chains resolving to the canonical live slug, and stale alias cache in `nestjs-ecommerce-api/src/modules/products/products.service.spec.ts` and `nestjs-ecommerce-api/test/products.e2e-spec.ts`

### Implementation for User Story 3

- [ ] T024 [US3] Implement nested variant DTO validation for SKU, price, stock, dynamic attributes, and optional image in `nestjs-ecommerce-api/src/modules/products/dto/product-variant.dto.ts`
- [ ] T025 [P] [US3] Implement create-product DTO validation and required inputs in `nestjs-ecommerce-api/src/modules/products/dto/create-product.dto.ts`
- [ ] T026 [P] [US3] Implement patch DTO validation and supplied-field-only semantics in `nestjs-ecommerce-api/src/modules/products/dto/update-product.dto.ts`
- [ ] T027 [US3] Implement deterministic normalized slug generation and same-request SKU duplicate checks in `nestjs-ecommerce-api/src/modules/products/products.service.ts`
- [ ] T028 [US3] Implement create defaults, shared/fallback Category existence validation, and Prisma uniqueness-conflict translation in `nestjs-ecommerce-api/src/modules/products/products.service.ts`; hierarchy, slug aliases, and Category CRUD remain owned by module 004
- [ ] T029 [US3] Implement partial product updates and unique slug regeneration on name changes; coordinate SKU/stock edits through the shared Inventory mutation API in `nestjs-ecommerce-api/src/modules/products/products.service.ts` and `nestjs-ecommerce-api/src/modules/inventory/inventory-reservation.service.ts`
- [ ] T030 [US3] Implement administrator-only POST/PATCH routes and Swagger response metadata in `nestjs-ecommerce-api/src/modules/products/products.controller.ts`
- [ ] T031 [US3] Atomically create ProductSlugAlias and update the live slug, invalidate affected detail keys, and implement former-slug alias lookup/308 redirect to the canonical slug in `nestjs-ecommerce-api/src/modules/products/products.service.ts` and `nestjs-ecommerce-api/prisma/schema.prisma`
- [ ] T032 [US3] Document create/update bodies, responses, and validation/authorization/conflict outcomes in `specs/002-products-module/contracts/products.openapi.yaml`
- [ ] T033 [US3] Run the focused mutation unit and e2e tests in `nestjs-ecommerce-api/src/modules/products/products.service.spec.ts` and `nestjs-ecommerce-api/test/products.e2e-spec.ts`

**Checkpoint**: US3 is independently testable and product writes are restricted to administrators.

## Phase 6: User Story 4 - Remove or Hide Products (Priority: P2)

**Goal**: Preserve order history by hiding referenced products and hard-delete products with no order references.

**Independent Test**: Remove a referenced and an unreferenced product as an administrator; verify snapshot-based references are retained despite a stale zero count, positive counts are retained, only products with no snapshot and zero count are deleted, caches are invalidated, and unauthorized requests are rejected in `nestjs-ecommerce-api/test/products.e2e-spec.ts`.

### Tests for User Story 4

**Write these tests first and verify they fail before implementation.**

- [ ] T034 [P] [US4] Add failing unit tests for snapshot-based hide, positive-count hide, snapshot/count mismatch retention, unreferenced delete, missing product, transaction conflict handling, and cache invalidation in `nestjs-ecommerce-api/src/modules/products/products.service.spec.ts`
- [ ] T035 [P] [US4] Add failing e2e tests for hide/delete outcomes, preserved order snapshots, stale-cache prevention, and administrator authorization in `nestjs-ecommerce-api/test/products.e2e-spec.ts`

### Implementation for User Story 4

- [ ] T036 [US4] In one transaction, check order snapshots and `orderReferenceCount`; hide if either indicates a reference, retain and log mismatches, and hard-delete only when neither indicates a reference in `nestjs-ecommerce-api/src/modules/products/products.service.ts`
- [ ] T037 [US4] Implement administrator-only `DELETE /api/v1/products/{id}` and the HTTP 200 `{ "outcome": "deleted" | "hidden", "id": "<product-id>" }` result in `nestjs-ecommerce-api/src/modules/products/products.controller.ts`
- [ ] T038 [US4] Invalidate the affected detail key after a successful hide or delete in `nestjs-ecommerce-api/src/modules/products/products.service.ts`
- [ ] T039 [US4] Document removal outcomes and 200/401/403/404 responses in `specs/002-products-module/contracts/products.openapi.yaml`
- [ ] T040 [US4] Run the focused removal unit and e2e tests in `nestjs-ecommerce-api/src/modules/products/products.service.spec.ts` and `nestjs-ecommerce-api/test/products.e2e-spec.ts`

**Checkpoint**: Product removal preserves snapshots and prevents stale customer detail responses.

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Complete documentation alignment, observability, and repository-wide verification.

- [ ] T041 [P] Add the Products Swagger tag and reconcile controller documentation with the contract in `nestjs-ecommerce-api/src/main.ts` and `nestjs-ecommerce-api/src/modules/products/products.controller.ts`
- [ ] T042 [P] Ensure cache failures, product mutations, and order-reference count/snapshot mismatches are observable without logging bearer credentials in `nestjs-ecommerce-api/src/modules/products/products.service.ts`
- [ ] T043 Run final Prisma schema validation after all model edits using `nestjs-ecommerce-api/prisma/schema.prisma`
- [ ] T044 Run focused product and guard unit tests in `nestjs-ecommerce-api/src/modules/products/products.service.spec.ts` and `nestjs-ecommerce-api/src/common/guards/jwt-auth.guard.spec.ts`
- [ ] T045 Run the product API and persistence e2e suites in `nestjs-ecommerce-api/test/products.e2e-spec.ts` and `nestjs-ecommerce-api/test/products.persistence.e2e-spec.ts`
- [ ] T046 Run the full unit suite, e2e suite, and build using `nestjs-ecommerce-api/package.json`
- [ ] T047 Execute the database, cache, API, and removal scenarios; for SC-001 warm the Redis key, time 1,000 sequential service calls without concurrent benchmark traffic, verify at least 950 are under 5 ms, and record runtime/environment in `specs/002-products-module/quickstart.md`
- [ ] T048 Execute the SC-003 protocol in `specs/002-products-module/quickstart.md` with at least 20 representative sessions, and record at least 95% first-session success.

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No prerequisite.
- **Foundational (Phase 2)**: Depends on Setup and blocks all user stories. T002/T003 write failing persistence/auth tests before T006/T004 implement their behavior. Cross-feature prerequisites: Orders task T001 creates `InventoryModule` before T005 imports it; Products T006 provides Product/variant schema before Orders task T004/T005; Orders T005 creates Order/snapshot schema before Product US4 snapshot-based removal tests/implementation. Product T005 and Orders T007 both edit `app.module.ts`; apply their registrations sequentially and retain both imports. Orders T011 must complete before Product T029 consumes the Inventory API.
- **US1 and US2 (Phases 3-4)**: Both depend on Foundation. Their tests can be prepared independently, but implementation is sequenced because they extend the same product service/controller files.
- **US3 (Phase 5)**: Depends on Foundation and the public product module/service established by US1/US2.
- **US4 (Phase 6)**: Depends on Foundation and the product update/cache behavior established by US3.
- **Polish (Phase 7)**: Depends on all selected stories.

### User Story Dependency Graph

- `Setup (T001) -> Foundation (T002-T006); T002 -> T006; T003 -> T004; Orders T001 -> Product T005; Product T005 -> Orders T007 (shared app.module.ts); Product T006 -> Orders T004 -> Orders T005 (Product schema precedes failing Orders tests, which precede Order schema edits)`
- `Foundation -> US1 Discovery (T007-T013)`
- `Foundation -> US2 Details tests (T014-T015); US1 -> US2 implementation (T016-T020)`
- `US1 + US2 -> US3 Create/Update (T021-T033)`
- `US3 alias tests T023 -> alias implementation T031`
- `US3 -> US4 Remove/Hide (T034-T040); Orders T005 -> US4 snapshot-based tests/removal`
- `US1 + US2 + US3 + US4 -> Polish (T041-T048)`

### Parallel Opportunities

- **Foundation**: T002 persistence tests, T003 optional-auth tests, and T005 module wiring touch separate files and can proceed in parallel; T006 follows T002, T004 follows T003, and all foundational tasks complete before user stories.
- **US1**: T007 unit tests and T008 e2e tests can be written in parallel before implementation.
- **US2**: T014 unit tests and T015 e2e tests can be written in parallel before implementation.
- **US3**: T021 unit tests and T022 e2e tests can be written in parallel; T023 alias tests follow because they touch both test files. After T024, T025 and T026 can proceed in parallel.
- **US4**: T034 unit tests and T035 e2e tests can be written in parallel before implementation.
- Story implementations should be sequenced because they update shared `products.service.ts` and `products.controller.ts` files.

## Implementation Strategy

### MVP First

1. Complete Setup and Foundation.
2. Complete US1 and validate catalog filtering, sorting, paging, and visibility independently.
3. Add US2 for the P1 product-detail experience and cache behavior.
4. Deliver US3 and US4 as administrator capabilities after customer reads are stable.

### Incremental Delivery

1. Setup + Foundation -> US1 catalog discovery.
2. Add US2 product details and cache.
3. Add US3 administrator create/update.
4. Add US4 history-safe removal.
5. Finish operational and full-suite validation.

### Integration Boundary

Product management owns product/category persistence and only the `product:detail:<slug>` cache namespace. It does not read or mutate `stock:lock:<sku>` or cart keys. SKU/stock mutations use the shared Inventory module API, which rejects active reservations with HTTP 409 and prevents a reservation from racing the mutation. Order snapshots are authoritative; removal checks snapshots and `orderReferenceCount`, retaining on either signal or mismatch. Every order writer must persist the embedded snapshot and update the count in the same MongoDB transaction. Product US3 mutation-guard integration depends on Orders T011 in `specs/003-order-module/tasks.md`; removal tests and implementation depend on the Orders-owned Order/snapshot schema introduced by Orders T005.

## Completion Note

- **Total tasks**: 48
- **Task counts by user story**: US1 7, US2 7, US3 13, US4 7
- **Independent test criteria**:
  - **US1**: Guests/admins receive the appropriate filtered catalog with correct sorting, pagination, and validation.
  - **US2**: Details by slug include category/variants and verify visibility, cache behavior, and current data.
  - **US3**: Administrators can create/update valid products; invalid references, duplicate identifiers, and unauthorized writes are rejected.
  - **US4**: Snapshot references or positive counts retain products; only products with neither are deleted; mismatches are logged and authorization/cache outcomes are verified.
- **Parallel opportunities**: Foundation schema/auth tests/module wiring; each story's independent unit/e2e test files; create/update DTO files after the shared variant DTO exists.
- **Suggested MVP**: Foundation plus US1; include US2 for a usable P1 catalog experience.
- **Format validation**: Task IDs are sequential; each task starts with a checkbox and ID, uses story labels only in story phases, has a path, and uses `[P]` only for isolated work.
