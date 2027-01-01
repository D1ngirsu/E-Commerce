# Implementation Plan: Order Module

**Branch**: `003-order-module` | **Date**: 2027-01-01 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/003-order-module/spec.md`

## Summary

Implement checkout and the complete order lifecycle for COD and online payments, with per-order expiring inventory reservations, immutable purchase snapshots, signed payment notifications, customer order history, and administrator fulfillment. A shared Inventory module owns atomic reservations and mutation coordination; Orders and Products consume that boundary without importing one another. Orders integrates with the Product/variant contract from feature 002 rather than defining a competing product model. Cart-originated checkouts are explicitly marked, and Cart cleanup is retried from durable Order state after finalization. MongoDB transactions protect order and committed inventory changes; Redis Lua scripts protect active reservation totals, with durable order state and retryable settlement to bridge the two stores.

## Technical Context

**Language/Version**: TypeScript 5.7, Node.js (project runtime), NestJS 11

**Primary Dependencies**: Prisma 6.19, MongoDB, ioredis 6, class-validator, class-transformer, Swagger, Jest

**Storage**: MongoDB through Prisma on replica set `rs0`; Redis for aggregate SKU reservations and per-order reservation tokens

**Testing**: Jest unit tests, NestJS integration tests, and existing Jest/Supertest e2e suite

**Target Platform**: NestJS HTTP API service

**Project Type**: Backend modular monolith

**Performance Goals**: Maintain correctness during 1,000 concurrent purchase attempts competing for a bounded SKU quantity; 15-minute online reservation expiry

**Constraints**: `/api/v1`, existing global validation and response conventions, current JWT/role guards, provider secrets in validated configuration, MongoDB replica-set transactions, idempotent Redis/Mongo settlement, and no new service dependency without evidence.

**Scale/Scope**: Six order endpoints; checkout, COD confirmation, VNPay/Stripe notification handling, expiry/cancellation, customer history, administrator listing and fulfillment.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- [x] Feature respects the modular-monolith boundaries and common/infrastructure layers.
- [x] Data access uses Prisma/MongoDB replica-set transactions where atomicity is required.
- [x] Authentication and authorization use existing JWT and role guards; ownership is enforced in Orders.
- [x] Redis uses the documented `stock:lock:<sku>` key plus per-order settlement records; TTL applies to individual online holds rather than the shared SKU total.
- [x] API routes use `/api/v1`, DTO validation, Swagger, and existing response/error conventions.
- [x] Required unit, integration, and e2e tests are planned before implementation.
- [x] Docker, environment validation, logging, and operational dependencies remain sound.
- [x] No constitution exception is proposed; Redis/MongoDB cross-store work uses idempotent compensation and retry rather than claiming a distributed transaction.
- [x] Orders has a one-way dependency on Cart's exported cleanup API; Cart does not import Orders, and direct checkouts never trigger cleanup.

The current source schema has only `Account` and `ProviderIdentity`; `src/modules/orders/`, `products/`, `cart/`, and `inventory/` have no implementation files. Feature 002 defines embedded product variants and a transactional order-reference count. Implementation MUST integrate with that shared model and must not add a competing Product or cart authority. If feature 002's schema is not available before Orders implementation, that is a blocking dependency to resolve before the inventory adapter is implemented.

## Project Structure

### Documentation (this feature)

```text
specs/003-order-module/
├── checklists/requirements.md
├── contracts/orders.openapi.yaml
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
├── prisma/
│   └── schema.prisma                 # Order models/enums and product-variant integration
├── src/
│   ├── app.module.ts                 # Register OrdersModule
│   ├── config/
│   │   └── payment.config.ts         # Validated provider configuration
│   └── modules/
│       ├── cart/                      # Cart cleanup provider; owned by feature 005
│       │   ├── cart.module.ts
│       │   └── cart.service.ts
│       ├── inventory/
│       │   ├── inventory.module.ts
│       │   ├── inventory-reservation.service.ts
│       │   └── inventory-reservation.service.spec.ts
│       └── orders/
│           ├── dto/
│           ├── payment/
│           ├── orders.controller.ts
│           ├── orders.module.ts
│           ├── orders.service.ts
│           ├── order-expiry.processor.ts
│           └── *.spec.ts
└── test/
    └── orders.e2e-spec.ts
```

**Structure Decision**: Keep order lifecycle and payment behavior in `nestjs-ecommerce-api/src/modules/orders/`. Use `nestjs-ecommerce-api/src/modules/inventory/` as a shared boundary for stock reservations and coordination with Product SKU/stock mutations. Orders and Products depend on Inventory, avoiding a circular import. Orders may additionally depend on the Cart cleanup API from feature 005; Cart depends on Products but never on Orders. Shared persistence and Redis connections remain in infrastructure modules; the expiry processor stays within Orders.

The shared inventory boundary lives in `nestjs-ecommerce-api/src/modules/inventory/`. It owns the Redis reservation keys and coordinates reservation creation/settlement with Product SKU or stock mutations. Product mutations use its public API to reject active holds with HTTP 409 and to prevent a new hold from racing the mutation; Products does not inspect inventory Redis keys directly. Orders and Products depend on Inventory, not on each other.

Cart-originated checkout uses `checkoutSource=CART` in the request and persists it with the Order; omitted source is `DIRECT`. Only a successfully finalized Cart-originated Order schedules cleanup. The Order stores `cartCleanupStatus` so the existing recovery processor can retry after Redis failure without misreporting order success.

Stripe signature verification requires the original request bytes. Preserve raw request bodies using the Nest application option in `nestjs-ecommerce-api/src/main.ts`; do not change parsing or response behavior for other routes.

## Complexity Tracking

No constitution violations requiring justification.

## Post-Design Constitution Re-check

- [x] Orders remains within its module and consumes Product inventory through an explicit boundary.
- [x] Transactional order/status/product changes are planned against MongoDB replica set; Redis work is independently idempotent and recoverable.
- [x] Existing JWT/role authorization is reused, and payment callbacks verify signed provider input.
- [x] Shared `stock:lock:<sku>` totals are not given a TTL that could clear other orders' holds; per-order reservations expire independently and settlement is replay-safe.
- [x] All six routes, request/response shapes, provider callback input, validation, and role access are represented in the OpenAPI contract.
- [x] Tests cover contention, retries, expiry/payment/cancel races, ownership, permissions, and status history before implementation.
- [x] Existing MongoDB replica-set and Redis operational dependencies are unchanged; provider settings remain runtime secrets.
- [x] Cart-origin cleanup is explicit, durable, retryable, and does not create a Cart-to-Orders import cycle.

## Agent Context

No agent-context update script is present in `.specify/scripts/powershell/`; the implementation context is recorded in these design artifacts.
