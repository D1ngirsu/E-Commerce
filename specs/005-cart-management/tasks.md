# Tasks: Cart Management

**Input**: Design documents from `specs/005-cart-management/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/cart.openapi.yaml`, and `quickstart.md`

**Tests**: Required by Constitution VI. Write focused failing tests before implementing non-trivial behavior.

**Organization**: Tasks are grouped by the four user stories in `spec.md`. Cart has no database schema migration.

## Phase 1: Setup

**Purpose**: Verify shared dependencies and scaffold Cart without changing existing modules.

- [ ] T001 Verify Redis, the Product internal lookup contract, Orders finalization files, and Jest/e2e commands in `nestjs-ecommerce-api/src/infrastructure/redis/redis.service.ts`, `specs/002-products-module/`, `specs/003-order-module/`, and `nestjs-ecommerce-api/package.json`
- [ ] T002 Create Cart module, controller, service, and DTO directories/files in `nestjs-ecommerce-api/src/modules/cart/`
- [ ] T003 Register CartModule in the existing application module without removing existing imports in `nestjs-ecommerce-api/src/app.module.ts`

## Phase 2: Foundational

**Purpose**: Establish reusable tests and fixtures before story behavior is implemented.

- [ ] T004 [P] Create RedisService and mocked Product lookup fixtures for Cart service tests in `nestjs-ecommerce-api/src/modules/cart/cart.service.spec.ts`
- [ ] T005 [P] Create authenticated USER and Redis cleanup fixtures for Cart e2e tests in `nestjs-ecommerce-api/test/cart.e2e-spec.ts`

**Checkpoint**: Cart can be tested with isolated Redis and Product providers; no Cart behavior has been implemented yet.

## Phase 3: User Story 1 - Review the current cart (Priority: P1)

**Goal**: Return a user's hash entries hydrated with current Product data, availability, and accurate totals.

**Independent Test**: Seed a Cart hash and mocked/current Products; verify empty and populated views, current prices, stale/unavailable entries, totals, and owner isolation.

### Tests for User Story 1

- [ ] T006 [P] [US1] Write failing Cart service tests for empty hashes, field decoding, batched Product hydration, current-price totals, unavailable lines, malformed Redis data, and dependency errors in `nestjs-ecommerce-api/src/modules/cart/cart.service.spec.ts`
- [ ] T007 [P] [US1] Write failing GET e2e tests for JWT enforcement, owner isolation, empty-cart response, and hydrated item response in `nestjs-ecommerce-api/test/cart.e2e-spec.ts`

### Implementation for User Story 1

- [ ] T008 [US1] Add a batched published Product/SKU lookup for Cart hydration and export the lookup provider from `nestjs-ecommerce-api/src/modules/products/products.service.ts` and `nestjs-ecommerce-api/src/modules/products/products.module.ts`
- [ ] T009 [US1] Import ProductsModule and implement Cart hash parsing, integrity checks, availability projection, and current-price totals in `nestjs-ecommerce-api/src/modules/cart/cart.module.ts` and `nestjs-ecommerce-api/src/modules/cart/cart.service.ts`
- [ ] T010 [US1] Expose authenticated `GET /cart` with documented CartView and dependency-error responses in `nestjs-ecommerce-api/src/modules/cart/cart.controller.ts`
- [ ] T011 [US1] Pass focused Cart read unit and e2e tests in `nestjs-ecommerce-api/src/modules/cart/cart.service.spec.ts` and `nestjs-ecommerce-api/test/cart.e2e-spec.ts`

**Checkpoint**: Customers can inspect their own current cart; unavailable entries remain visible as removable lines without affecting totals.

## Phase 4: User Story 2 - Add or change a cart quantity (Priority: P1)

**Goal**: Validate current published Product stock and set or remove the exact Redis field quantity.

**Independent Test**: Add a published SKU, replace its quantity, reject a quantity above stock without changing existing state, and remove it with a non-positive quantity.

### Tests for User Story 2

- [ ] T012 [P] [US2] Write failing unit tests for set/replace semantics, Product/SKU validation, insufficient stock, non-positive removal, TTL refresh, and atomic Redis failure behavior in `nestjs-ecommerce-api/src/modules/cart/cart.service.spec.ts`
- [ ] T013 [P] [US2] Write failing POST e2e tests for DTO validation, published-product access, insufficient stock, and successful refreshed Cart responses in `nestjs-ecommerce-api/test/cart.e2e-spec.ts`

### Implementation for User Story 2

- [ ] T014 [US2] Implement Product-backed set-quantity behavior and atomic HSET/HDEL plus 30-day TTL handling in `nestjs-ecommerce-api/src/modules/cart/cart.service.ts`
- [ ] T015 [US2] Add `productId`, `sku`, and integer `quantity` validation and expose authenticated `POST /cart/items` in `nestjs-ecommerce-api/src/modules/cart/dto/set-cart-item.dto.ts` and `nestjs-ecommerce-api/src/modules/cart/cart.controller.ts`
- [ ] T016 [US2] Pass focused set-quantity unit and e2e tests in `nestjs-ecommerce-api/src/modules/cart/cart.service.spec.ts` and `nestjs-ecommerce-api/test/cart.e2e-spec.ts`

**Checkpoint**: A customer can set an exact quantity for a currently valid variant; failed validation preserves prior Redis state.

## Phase 5: User Story 3 - Remove items or clear the cart (Priority: P1)

**Goal**: Remove one variant or clear only the authenticated user's entire Cart.

**Independent Test**: Remove existing and absent fields, remove the final field, clear a non-empty cart, and verify another user's hash is unchanged.

### Tests for User Story 3

- [ ] T017 [P] [US3] Write failing unit tests for single-field deletion, idempotent absent-field removal, empty-key deletion, full-key deletion, and TTL behavior in `nestjs-ecommerce-api/src/modules/cart/cart.service.spec.ts`
- [ ] T018 [P] [US3] Write failing DELETE e2e tests for path validation, owner isolation, refreshed Cart response, and clear confirmation in `nestjs-ecommerce-api/test/cart.e2e-spec.ts`

### Implementation for User Story 3

- [ ] T019 [US3] Implement atomic single-item removal, empty-hash deletion, TTL handling, and full-cart clear in `nestjs-ecommerce-api/src/modules/cart/cart.service.ts`
- [ ] T020 [US3] Expose authenticated `DELETE /cart/items/:productId/:sku` and `DELETE /cart` with documented responses in `nestjs-ecommerce-api/src/modules/cart/cart.controller.ts`
- [ ] T021 [US3] Pass focused removal/clear unit and e2e tests in `nestjs-ecommerce-api/src/modules/cart/cart.service.spec.ts` and `nestjs-ecommerce-api/test/cart.e2e-spec.ts`

**Checkpoint**: Customers can remove unavailable items and clear only their own cart; empty hashes do not remain in Redis.

## Phase 6: User Story 4 - Finalize an order from cart contents (Priority: P1)

**Goal**: Let Orders remove only unchanged purchased cart fields after durable COD or verified online finalization.

**Independent Test**: Verify failed/pending orders retain the Cart, finalized orders remove matching fields, and changed/new fields survive a delayed or retried cleanup.

### Tests for User Story 4

- [ ] T022 [P] [US4] Write failing CartService tests for exact-snapshot compare-and-delete, changed/new field preservation, retry idempotency, TTL, and Redis failure in `nestjs-ecommerce-api/src/modules/cart/cart.service.spec.ts`
- [ ] T023 [P] [US4] Write failing Orders persistence, checkout, payment-webhook, and recovery-worker tests for `checkoutSource`, pending cleanup state, direct-order exclusion, post-commit retry, and committed-order success in `nestjs-ecommerce-api/src/modules/orders/orders.persistence.spec.ts`, `nestjs-ecommerce-api/src/modules/orders/orders.service.spec.ts`, `nestjs-ecommerce-api/src/modules/orders/payment/payment-webhook.service.spec.ts`, and `nestjs-ecommerce-api/src/modules/orders/order-expiry.processor.spec.ts`

### Implementation for User Story 4

- [ ] T024 [US4] Implement atomic `removeOrderedItems(userId, orderItems)` snapshot comparison and export CartService from `nestjs-ecommerce-api/src/modules/cart/cart.service.ts` and `nestjs-ecommerce-api/src/modules/cart/cart.module.ts`
- [ ] T025 [US4] Integrate the Cart cleanup provider into Orders: invoke it after committed COD/PAID only when the Orders-owned `checkoutSource` is `CART`, mark the existing persisted cleanup state complete after success, and retry pending cleanup through the recovery worker in `nestjs-ecommerce-api/src/modules/orders/orders.module.ts`, `nestjs-ecommerce-api/src/modules/orders/orders.service.ts`, `nestjs-ecommerce-api/src/modules/orders/payment/payment-webhook.service.ts`, and `nestjs-ecommerce-api/src/modules/orders/order-expiry.processor.ts`
- [ ] T026 [US4] Pass Cart cleanup unit tests and Orders persistence, checkout, payment, and recovery integration tests in `nestjs-ecommerce-api/src/modules/cart/cart.service.spec.ts`, `nestjs-ecommerce-api/src/modules/orders/orders.persistence.spec.ts`, `nestjs-ecommerce-api/src/modules/orders/orders.service.spec.ts`, `nestjs-ecommerce-api/src/modules/orders/payment/payment-webhook.service.spec.ts`, `nestjs-ecommerce-api/src/modules/orders/order-expiry.processor.spec.ts`, and `nestjs-ecommerce-api/test/orders.e2e-spec.ts`

**Checkpoint**: Cart cleanup follows committed order state only and cannot erase cart edits made after checkout.

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Align documentation and validate operational, contract, and quality requirements.

- [ ] T027 [P] Synchronize Cart controller Swagger metadata with `specs/005-cart-management/contracts/cart.openapi.yaml` in `nestjs-ecommerce-api/src/modules/cart/cart.controller.ts`
- [ ] T028 [P] Document Cart endpoints, Redis TTL behavior, and Products/Orders boundaries in `nestjs-ecommerce-api/README.md`
- [ ] T029 Run all scenarios in `specs/005-cart-management/quickstart.md`, measure 1,000 Redis mutations against SC-001, and record runtime/environment results in `specs/005-cart-management/quickstart.md`
- [ ] T030 Run the focused Cart and Orders unit/e2e suites plus `npm run build` from `nestjs-ecommerce-api/`

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: T001 verifies dependencies; T002 creates the module scaffold; T003 registers the scaffold.
- **Foundational (Phase 2)**: Depends on Setup; test fixtures T004/T005 block all story tests from having to invent providers or auth setup.
- **US1 (Phase 3)**: Depends on Foundation and the Products schema/module and published-product read implementation from `specs/002-products-module/`; Cart's Product lookup adapter is T008.
- **US2 (Phase 4)**: Depends on the Product lookup contract and Cart hash parser/service from US1.
- **US3 (Phase 5)**: Depends on the Cart service/controller foundation; it does not depend on order finalization.
- **US4 (Phase 6)**: Depends on CartService and the Orders checkout/payment finalization flows from `specs/003-order-module/`; it adds the one-way Orders-to-Cart dependency.
- **Polish (Phase 7)**: Depends on all Cart stories and cross-module integrations.

### User Story Dependency Graph

- `Setup T001 -> T002 -> T003 -> Foundation T004/T005`
- `Foundation -> US1 T006/T007 -> Product lookup T008 -> Cart read T009/T010 -> T011`
- `US1 -> US2 T012/T013 -> T014/T015 -> T016`
- `US1 + US2 -> US3 T017/T018 -> T019/T020 -> T021`
- `US1 + US2 + US3 + Orders T013/T021 -> US4 T022/T023 -> T024/T025 -> T026`
- `US1 + US2 + US3 + US4 -> Polish T027-T030`

### Cross-Feature Dependencies

- Product lookup task T008 requires the ProductsModule/service scaffold and current Product/variant model from `specs/002-products-module/`; Cart must not query Prisma collections directly.
- Orders owns the `checkoutSource` field, cleanup status persistence, and recovery-worker base in `specs/003-order-module/tasks.md` T005, T012-T013, T021, and T025-T027. Cart T025 only wires the cleanup provider into those existing Orders flows; it requires Cart T024 and the Orders-owned prerequisite tasks. Cart imports neither OrdersModule nor order services.
- Cart T003 registers CartModule in `app.module.ts`; sequence it before or merge it with Orders T007, preserving both module registrations. Cart T025 adds the one-way CartModule import to `orders.module.ts`; avoid parallel edits to that file.

### Parallel Opportunities

- Foundation fixtures T004 and T005 use separate unit/e2e files.
- US1 tests T006/T007, US2 tests T012/T013, and US3 tests T017/T018 can be written in parallel.
- US4 Cart cleanup tests T022 and Orders finalization tests T023 use separate test files.
- OpenAPI synchronization T027 and README documentation T028 can proceed independently after routes stabilize.

## Parallel Example: User Story 1

```text
Task: T006 CartService hydration, stale-entry, and total unit tests
Task: T007 GET /cart authentication and response e2e tests
```

## Implementation Strategy

### MVP First

1. Complete Setup and Foundation.
2. Complete US1 and US2 together: customers can add a current variant and review its refreshed price/availability.
3. Validate owner isolation, exact set semantics, TTL, and stale Product behavior.
4. Add single/full removal (US3), then integrate finalization cleanup (US4).

### Incremental Delivery

1. Setup + Foundation -> module, test fixtures, and API registration.
2. US1 + US2 -> useful Cart reads and writes with current Product data.
3. US3 -> complete customer-managed Cart lifecycle.
4. US4 -> safe cleanup after committed order finalization.
5. Polish -> API docs, quickstart, benchmark, e2e, and build.

## Notes

- Cart has no Prisma schema/model task and does not reserve inventory.
- Tests MUST fail before the corresponding behavior is implemented, per Constitution VI.
- Every task uses the required checkbox, sequential ID, optional `[P]`, story label for story phases, and an exact repository-relative path.

## Completion Summary

- **Total tasks**: 30
- **Task counts by user story**: US1 6, US2 5, US3 5, US4 5
- **Independent test criteria**:
  - **US1**: Current Product data, totals, availability, empty Cart, and owner isolation are correct.
  - **US2**: Exact quantity updates work; invalid/unavailable/over-stock writes leave Redis unchanged; TTL is correct.
  - **US3**: Single-field and full-cart deletion affect only the authenticated user's Cart and remove empty keys.
  - **US4**: Cleanup runs only after finalization and preserves fields changed after the order snapshot.
- **Parallel opportunities**: Foundation fixtures and per-story unit/e2e tests; US4 Cart and Orders tests; final OpenAPI and README edits.
- **Suggested MVP**: US1 + US2 (review current cart and add/set quantities).
- **Format validation**: Task IDs are sequential; all tasks have checkboxes, exact paths, story labels in story phases, and `[P]` only for independent work.
