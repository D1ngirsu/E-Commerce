# Implementation Plan: Products Module

**Feature Branch**: `002-products-module` (planned; current Git branch remains `main`) | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/002-products-module/spec.md`

## Summary

Implement public product discovery and detail views, plus administrator-only product creation, updates, publication control, and removal. Keep variants embedded in product documents, enforce slug and cross-product SKU uniqueness with MongoDB indexes, validate duplicate SKUs within each request, and use Redis cache-aside for product details. Products integrate with the shared Category ownership defined for module 004 and read Orders-owned snapshots for safe removal; category and order lifecycle endpoints remain out of scope. If module 004 is unavailable for isolated implementation, a temporary minimum Category fallback may be used only for existence validation.

## Technical Context

**Language/Version**: TypeScript 5.7, Node.js (NestJS 11 runtime)

**Primary Dependencies**: NestJS 11, Prisma Client 6.19, `class-validator`, `class-transformer`, `@nestjs/swagger`, `ioredis`; no new runtime dependencies planned.

**Storage**: MongoDB 7 replica set via Prisma; Redis 7 for product-detail cache.

**Testing**: Jest 30 unit tests, Nest testing utilities, Supertest e2e tests; Prisma schema validation/generation and existing build gates.

**Target Platform**: Existing NestJS HTTP service under `nestjs-ecommerce-api/`, API prefix `/api/v1`.

**Project Type**: Backend modular monolith.

**Performance Goals**: Meet SC-001 with no concurrent benchmark traffic by timing 1,000 sequential warm-cache calls from immediately before the detail-service Redis lookup through cached-payload decoding; at least 950 calls must take <5 ms. Exclude authorization, HTTP serialization, client/network latency, and database misses; record runtime and environment. Product-detail cache TTL is 600 seconds. No catalog-list latency target was supplied.

**Constraints**: Public browsing; admin-only mutations; `@Public()` currently bypasses the global JWT guard, so public reads need an optional-auth path for administrators to inspect unpublished products. Preserve embedded variants and order snapshots. SKU/stock mutations must coordinate through the shared Inventory module and never access reservation keys directly. Use the existing response/error behavior and validation settings. Product-detail Redis errors must be observable; cache failures must not silently return success-shaped data.

**Scale/Scope**: Product list/search/detail, admin create/update/remove, product persistence and order-reference/snapshot read integration needed for those flows, related Swagger contract and tests. Full category management, checkout, payment, cart, review/rating calculation, and inventory reservation creation/settlement are out of scope; SKU/stock mutation coordination through the shared Inventory API is in scope.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- [x] Feature respects the modular-monolith boundaries and common/infrastructure layers. Product behavior stays in `src/modules/products`; the optional-auth behavior is a narrowly scoped common guard/decorator change.
- [x] Data access uses Prisma/MongoDB replica-set transactions where atomicity is required. Product variants and order item snapshots remain embedded; use transactions for order-reference updates and conditional removal where a multi-document operation is required.
- [x] Authentication and authorization use existing guards, Redis rotation, and token revocation rules. Mutations use existing global JWT and role guards; optional authentication is limited to public reads.
- [x] Redis cart, cache, stock-lock, and TTL behavior follow documented key semantics. Add only `product:detail:<slug>` with a 600-second TTL; do not read, overwrite, or delete `stock:lock:<sku>` or cart keys from the products module.
- [x] API routes use `/api/v1`, DTO validation, Swagger, interceptors, and exception filters. Preserve the existing global prefix and validation settings; document success and error responses. No global response/filter behavior change is planned.
- [x] Required unit, integration, and e2e tests are planned before implementation. Cover unique-index behavior, optional auth, cache invalidation/failure, order-safe removal, public filters, and validation.
- [x] Docker, environment validation, logging, and operational dependencies remain sound. Reuse existing Mongo replica-set and Redis Compose services; no environment variables or services are added; log cache failures explicitly.
- [x] Any exception is justified in Complexity Tracking. No constitution exception is proposed.

**Gate result (pre-research)**: PASS. The scope reuses existing infrastructure, does not alter shared response or inventory-lock conventions, and relies on the configured MongoDB replica set for required transactions.

## Phase 0: Outline & Research

Research decisions and sources are recorded in [research.md](./research.md). Key decisions:

- Keep variants as an embedded Prisma composite type and add `@@unique([variants.sku])` for cross-document SKU uniqueness. Reject duplicate SKUs within a single product in application validation because MongoDB unique multikey indexes do not reject repeated array values in one document.
- Use a unique product slug index, a compound category/publication index, and an index on embedded order snapshot product IDs.
- Normalize search whitespace and use case-insensitive name/description matching supported by Prisma's MongoDB connector.
- Treat module 004 as the Category authority and the Orders module as the owner of Order/snapshot persistence: Products uses shared Category identity/live slug and reads embedded order snapshots for safe removal, but does not add order lifecycle or checkout APIs.
- Scope optional JWT authentication to product reads. Anonymous requests continue to work; a supplied invalid bearer token is rejected; an authenticated administrator may see unpublished products.
- Cache only product detail data. Invalidate both previous and current slug keys after rename; use bounded, explicit logging/fallback behavior for Redis failures.

## Phase 1: Design & Contracts

- [Data model](./data-model.md) describes Product, embedded ProductVariant, Category, and embedded order-item snapshots, including validation, indexes, and removal behavior.
- [OpenAPI contract](./contracts/products.openapi.yaml) defines public browsing, optional admin visibility, admin-only writes, paging, payloads, and error responses.
- [Quickstart](./quickstart.md) defines local validation prerequisites and expected outcomes.
- Prisma schema work is performed in `nestjs-ecommerce-api/prisma/schema.prisma`; database changes are applied with `prisma db push` and generated with `prisma generate`, not Prisma Migrate.
- Update agent context: no agent-context update script or matching context file exists in this repository; no project-wide agent guidance was changed.

### Post-Design Constitution Check

- [x] Modular boundaries remain intact; no Products-to-Categories/Orders module import cycle is introduced.
- [x] Embedded variants and order snapshots preserve the document approach; unique indexes and replica-set transactions support data integrity.
- [x] Existing JWT and role guards protect mutations; optional authentication is isolated to public product reads.
- [x] Product cache uses its own key namespace and TTL; stock locks and cart keys remain owned by inventory/cart behavior.
- [x] Product operations retain `/api/v1`, global DTO validation, and Swagger documentation without changing the existing response envelope.
- [x] Unit, database integration, and e2e coverage is planned for each critical behavior.
- [x] Existing Compose health dependencies, configuration, and observability conventions are preserved.

**Gate result (post-design)**: PASS, subject to the documented integration boundary for future order creation and stock-reservation flows.

## Implementation Approach

1. **Persistence foundation**: Add Product, embedded ProductVariant, and ProductSlugAlias. Orders owns the Order/OrderItemSnapshot schema and is the only order writer; Products reads those snapshots for safe removal. Both modules use the canonical embedded snapshot fields `productId`, `sku`, `productName`, `unitPrice`, `quantity`, and `variantAttributes`. Add unique slug, former-slug alias, and variant-SKU constraints and query indexes. Category is not created or extended here: Products references the shared Category entity owned by module 004; if isolated implementation is required, the temporary fallback may contain only existence-validation fields and must be linked/replaced during integration. `orderReferenceCount` is a transactional concurrency guard updated by every order writer when its snapshot is created.
2. **Public read path**: Implement query DTOs and a product service for published listing, filters, stable pagination/sorting, and detail-by-slug with category inclusion. Use a summary response for listing and complete variants for detail.
3. **Optional authentication**: Add narrowly scoped optional-auth metadata/guard behavior using the existing Passport JWT strategy. Public requests without a token remain anonymous; supplied credentials are validated; `RolesGuard` remains authoritative for admin mutations.
4. **Administrator mutations**: Add nested variant DTO validation, deterministic slug generation, category existence checks, duplicate-SKU checks within payloads, and explicit handling of database unique-index conflicts. Patch only supplied fields. Route SKU/stock changes through the shared Inventory mutation-coordination API so an active reservation returns HTTP 409 and no new reservation races the write. In a transaction, check both order snapshots and `orderReferenceCount`; retain and unpublish if either indicates a reference, and hard-delete only when neither does. Treat a mismatch conservatively by retaining the product and logging it.
5. **Cache and documentation**: Add detail cache-aside using `product:detail:<slug>` and a 600-second TTL. Invalidate old and new slugs on rename and persist a former-slug redirect alias so old addresses return HTTP 308 Permanent Redirect to the canonical current slug. Document the contract in Swagger and keep the OpenAPI artifact aligned.
6. **Verification**: Add failing persistence and behavior tests before implementation, then schema/database integration tests and e2e tests. Run schema validation/generation, affected tests, full e2e/build gates, and the 1,000-call SC-001 benchmark under the exact conditions in [quickstart.md](./quickstart.md).

**Integration boundary**: No Categories, Orders, Cart, or Inventory modules/models currently exist in the source tree. The Orders feature establishes the shared Inventory module; Products consumes its public API for reservation-safe SKU/stock changes and must not read reservation keys itself. Category integration is aligned with `specs/004-category-management/`: Products uses the shared Category identity and live slug contract instead of defining a second category hierarchy or slug authority. Category names, parent relationships, slug aliases, cache, and CRUD behavior remain owned by module 004. If module 004 is unavailable during isolated Product implementation, only a test-isolation fallback may validate minimum Category existence; it is not a production authority and must be migrated or linked/replaced by module 004 before production integration.

Order snapshot persistence is owned by Orders; Products requires snapshot read access for safe removal, while full order APIs remain out of scope. Products owns Product and its removal checks; Orders owns the Order lifecycle and is the only order writer. Both use `productId`, `sku`, `productName`, `unitPrice`, `quantity`, and `variantAttributes` for snapshots. Snapshot presence is authoritative for removal, while `orderReferenceCount` provides a write-conflict boundary: every order writer must persist the snapshot and increment the count in the same replica-set transaction. Removal hides a product if either the snapshot or count indicates a reference; on mismatch it retains the product and logs the inconsistency. SKU/stock edits are coordinated through the shared Inventory module, which rejects active reservations with HTTP 409 and prevents a reservation from racing a mutation. Products must not read or mutate `stock:lock:<sku>` or cart keys.

## Project Structure

### Documentation (this feature)

```text
specs/002-products-module/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── products.openapi.yaml
└── tasks.md                 # Generated by /speckit-tasks
```

### Source Code (repository root)

```text
nestjs-ecommerce-api/
├── prisma/
│   └── schema.prisma
├── src/
│   ├── common/
│   │   ├── decorators/
│   │   │   └── optional-auth.decorator.ts
│   │   └── guards/
│   │       └── jwt-auth.guard.ts
│   ├── app.module.ts
│   └── modules/
│       ├── inventory/              # Shared reservation/mutation coordination; implemented with Orders
│       └── products/
│           ├── products.module.ts
│           ├── products.controller.ts
│           ├── products.service.ts
│           ├── products.service.spec.ts
│           └── dto/
│               ├── list-products.dto.ts
│               ├── create-product.dto.ts
│               ├── update-product.dto.ts
│               └── product-variant.dto.ts
└── test/
    └── products.e2e-spec.ts
```

**Structure Decision**: Extend the existing single NestJS API project and Prisma schema. Product HTTP/domain behavior stays in `src/modules/products`; the only common-layer change is optional JWT handling required by public reads that can reveal unpublished products to administrators. Unit tests live beside source; API e2e coverage lives under the existing root `test/`.

## Complexity Tracking

No constitution violations or additional runtime dependencies are proposed.
