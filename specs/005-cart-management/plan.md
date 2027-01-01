# Implementation Plan: Cart Management

**Branch**: `005-cart-management` | **Date**: 2027-01-01 | **Spec**: [spec.md](./spec.md)

**Input**: Cart requirements in `C:\Users\Admin\Desktop\E-Commerce NESTJS DOC\cart_requirements.txt`; aligned with Products `002`, Orders `003`, and the project constitution.

## Summary

Implement an authenticated, per-user cart stored only as a Redis hash. The Cart module validates add/update requests and hydrates reads with current published product/variant data through Products, never storing prices in Redis. Cart owns a one-way internal cleanup API that Orders invokes only for explicitly Cart-originated orders after durable finalization; cleanup compares order item snapshots to current hash quantities so edits made after checkout are preserved. Orders persists pending cleanup state and retries failures through its recovery worker.

## Technical Context

**Language/Version**: TypeScript 5.7, Node.js, NestJS 11

**Primary Dependencies**: NestJS 11, ioredis 6, class-validator, class-transformer, Swagger, Jest; existing RedisService and ProductsModule

**Storage**: Redis 7 hash `cart:<userId>`; MongoDB/Prisma is read through Products only and receives no Cart persistence

**Testing**: Jest unit tests, NestJS testing utilities, Supertest e2e; Redis integration tests using existing project services

**Target Platform**: Existing NestJS API under `nestjs-ecommerce-api/`, `/api/v1`

**Project Type**: Backend modular monolith

**Performance Goals**: In 1,000 representative warm-connection item mutations after product validation, at least 950 Redis write operations complete in under 5 ms, excluding Product/MongoDB validation, HTTP serialization, and network time.

**Constraints**: All routes require USER JWT; owner ID comes only from the authenticated principal. Preserve the existing `cart:<userId>` hash, `<productId>:<sku>` field, quantity-only value, and 30-day TTL. Use existing infrastructure; add no MongoDB Cart model, Redis dependency, or environment secret.

**Scale/Scope**: Four Cart endpoints, current Product hydration and availability, Redis TTL/mutation semantics, and post-finalization cleanup integration. Checkout/payment/order lifecycle, stock reservation, and guest carts remain owned or excluded by other features.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- [x] Feature respects the modular-monolith boundaries: Cart depends on Products; Orders may depend on Cart's exported cleanup API; Cart never imports Orders.
- [x] No Prisma/MongoDB Cart records are added; current Product data is read through Products, and order cleanup acts only after Orders commits.
- [x] All Cart HTTP operations require the existing JWT guard and derive user identity from the authenticated principal.
- [x] Redis key, hash-field/value format, namespace, and 30-day inactivity TTL match the Cart requirement; no prices or product snapshots are stored.
- [x] Routes use `/api/v1`, validated DTOs, Swagger, and current response/error conventions.
- [x] Tests are planned before non-trivial implementation for isolation, current data, mutation atomicity, TTL, and cleanup races.
- [x] Existing Redis/MongoDB services and configuration are reused; Redis/Product errors remain observable.
- [x] No constitution exception or new runtime service is proposed.

**Gate result (pre-research)**: PASS. Cart uses the existing Redis infrastructure and preserves strict module ownership.

## Phase 0: Outline & Research

Research decisions and sources are recorded in [research.md](./research.md). Key decisions:

- Keep the Redis hash as the complete persisted Cart state. Store only positive quantities; use the first colon to separate Product ID from the remainder of an SKU when decoding a field.
- Use Products' internal read contract to validate a published product/SKU and hydrate current price/display fields. Revalidate checkout eligibility in Orders; Cart stock checks do not reserve inventory.
- Perform hash mutations and TTL changes atomically. Do not refresh TTL for reads; delete the key when its last field is removed.
- Expose a Cart cleanup method for Orders without a reverse dependency. Only orders with persisted `checkoutSource=CART` use it. Match `productId`, `sku`, and submitted quantity before removing a purchased line so a post-checkout edit is retained. Orders durably tracks pending cleanup and retries after Redis failures.

## Phase 1: Design & Contracts

- [Data model](./data-model.md) defines the Redis-only Cart, read projection, and order-cleanup snapshot contract.
- [OpenAPI contract](./contracts/cart.openapi.yaml) defines the four authenticated Cart routes and their errors.
- [Quickstart](./quickstart.md) defines local service prerequisites, API checks, latency measurement, and cross-module checkout validation.
- No Prisma schema change, migration, extra Redis namespace, or environment variable is required.

### Post-Design Constitution Re-check

- [x] Products owns Product reads and visibility; Cart owns the user hash; Orders owns order decisions and invokes cleanup only after committed finalization.
- [x] Cart data remains ephemeral Redis hash state; no database duplicate or persisted price is introduced.
- [x] JWT ownership, input validation, and error contracts are explicit for every endpoint.
- [x] Hash/TTL changes and snapshot-conditional cleanup are atomic and retry-safe.
- [x] Tests cover Redis/Product failures, authorization, stale lines, and checkout cleanup ordering.
- [x] Existing infrastructure is reused and operational failures are logged.

**Gate result (post-design)**: PASS, subject to the Orders module importing Cart's one-way cleanup API and invoking it after COD confirmation or verified online payment.

## Integration Boundary

```text
CartModule -> ProductsModule
OrdersModule -> CartModule (cleanup only after successful finalization)
```

Cart does not call Orders, and Products does not import Cart. Orders continues to revalidate submitted items and reserve stock itself. Only an order persisted with `checkoutSource=CART` is eligible for cleanup; omitted source defaults to `DIRECT`. For COD, cleanup becomes pending with the committed confirmation transaction. For online payment, cleanup becomes pending with the successful PAID transaction; pending, failed, expired, cancelled, and direct orders do not trigger cleanup. Orders invokes cleanup after commit and its recovery worker retries a durable pending state. A Redis cleanup failure must not make a committed order appear failed.

## Project Structure

### Documentation (this feature)

```text
specs/005-cart-management/
├── checklists/requirements.md
├── contracts/cart.openapi.yaml
├── data-model.md
├── plan.md
├── quickstart.md
├── research.md
├── spec.md
└── tasks.md
```

### Source Code (repository root)

```text
nestjs-ecommerce-api/
├── src/
│   ├── app.module.ts
│   └── modules/
│       ├── cart/
│       │   ├── cart.controller.ts
│       │   ├── cart.module.ts
│       │   ├── cart.service.ts
│       │   ├── cart.service.spec.ts
│       │   └── dto/
│       ├── orders/                  # Existing planned module consumes Cart cleanup API
│       └── products/                # Existing planned module supplies internal cart lookup
└── test/
    └── cart.e2e-spec.ts
```

**Structure Decision**: Extend the existing single NestJS API. Cart endpoints and Redis operations live in `src/modules/cart/`; the global RedisModule remains the only Redis connection owner. ProductsModule exports a narrow internal lookup contract; CartModule exports the cleanup provider for OrdersModule. Register CartModule in AppModule without replacing existing feature registrations.

## Complexity Tracking

No constitution violations or additional runtime dependencies are proposed.
