# Tasks: Order Module

**Input**: Design documents from `specs/003-order-module/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, and `contracts/orders.openapi.yaml`

**Tests**: Required by the feature specification and Constitution VI. Write focused failing tests before implementing each non-trivial behavior.

**Organization**: Tasks are grouped by user story and ordered by dependency.

## Phase 1: Setup

**Purpose**: Establish the Orders module and payment configuration boundary.

- [ ] T001 Create the Orders and shared Inventory module scaffolds in `nestjs-ecommerce-api/src/modules/orders/orders.module.ts` and `nestjs-ecommerce-api/src/modules/inventory/inventory.module.ts`, with their DTO, payment, and inventory service directories.
- [ ] T002 [P] Add validated VNPay/Stripe runtime configuration in `nestjs-ecommerce-api/src/config/payment.config.ts` using the variable names in `nestjs-ecommerce-api/.env.example` and no source-controlled secrets.
- [ ] T003 [P] Document local/test payment settings in `nestjs-ecommerce-api/README.md` and add secret-free provider placeholders to `nestjs-ecommerce-api/.env.example`.

## Phase 2: Foundational

**Purpose**: Resolve the shared Product dependency and establish persisted order and application wiring before story work.

**⚠️ CRITICAL**: All user stories depend on this phase. Do not create a competing Product or inventory collection if feature 002's schema is not yet implemented.

- [ ] T004 [P] Write failing Prisma schema/transaction tests in `nestjs-ecommerce-api/src/modules/orders/orders.persistence.spec.ts` for shared Product/variant references, canonical order snapshots, `orderReferenceCount`, `checkoutSource`, `cartCleanupStatus`, conditional embedded-stock changes, and transaction rollback before changing the schema.
- [ ] T005 Confirm the Product schema from `specs/002-products-module/data-model.md` and prerequisite task T006 in `specs/002-products-module/tasks.md` are present; extend `nestjs-ecommerce-api/prisma/schema.prisma` with the Orders-owned fields/state/history/indexes, including persisted checkout source and Cart-cleanup state, while preserving the shared snapshot shape.
- [ ] T006 Validate and generate the updated Prisma client from `nestjs-ecommerce-api/prisma/schema.prisma`; run `npx prisma validate` and `npx prisma generate` from `nestjs-ecommerce-api/`.
- [ ] T007 Register `OrdersModule`, `InventoryModule`, and `payment.config.ts` in `nestjs-ecommerce-api/src/app.module.ts`, and enable raw request-body capture in `nestjs-ecommerce-api/src/main.ts` for Stripe signature verification without changing other routes.

**Checkpoint**: Shared product inventory contract is confirmed, Prisma order records are generated, and the Orders module is reachable through the existing application.

## Phase 3: User Story 1 - Place an order (Priority: P1) 🎯 MVP

**Goal**: Accept COD and online checkouts with immutable snapshots and stock-safe behavior.

**Independent Test**: Submit valid COD and online checkouts against a seeded Product variant; verify CONFIRMED COD or PENDING online status, correct snapshots and totals, expected payment URL behavior, and no accepted quantity above available stock.

### Tests for User Story 1

- [ ] T008 [P] [US1] Write failing unit tests for per-SKU reservation, duplicate SKU aggregation, insufficient inventory, partial-reservation compensation, concurrent checkout contention, and reservation-vs-product-mutation races in `nestjs-ecommerce-api/src/modules/inventory/inventory-reservation.service.spec.ts`.
- [ ] T009 [P] [US1] Write failing checkout service tests for snapshot pricing, total calculation, COD immediate confirmation, online PENDING creation, and reservation rollback on persistence failure in `nestjs-ecommerce-api/src/modules/orders/orders.service.spec.ts`.
- [ ] T010 [P] [US1] Write failing checkout contract tests for authenticated access, request validation, COD response, and online payment URL response in `nestjs-ecommerce-api/test/orders.e2e-spec.ts`.

### Implementation for User Story 1

- [ ] T011 [US1] Implement the shared Inventory reservation API in `nestjs-ecommerce-api/src/modules/inventory/inventory-reservation.service.ts`: atomically reserve/settle per-order holds and coordinate product SKU/stock mutations so active holds reject with HTTP 409 and new reservations cannot race a mutation.
- [ ] T012 [P] [US1] Add checkout and shipping-address DTO validation, including optional `checkoutSource` (`DIRECT` or `CART`, default `DIRECT`), in `nestjs-ecommerce-api/src/modules/orders/dto/checkout.dto.ts` and `nestjs-ecommerce-api/src/modules/orders/dto/shipping-address.dto.ts`.
- [ ] T013 [US1] Implement checkout orchestration in `nestjs-ecommerce-api/src/modules/orders/orders.service.ts`: accept/persist `checkoutSource` (`DIRECT` default or `CART`), persist a recoverable settlement intent, load authoritative SKU/price/attributes, combine duplicate SKUs, reserve stock for both payment methods, create canonical snapshots, increment Product `orderReferenceCount` in the same transaction, set Cart cleanup pending on finalized Cart-origin COD orders, commit COD stock transactionally, and on an aborted checkout remove the incomplete Order and decrement affected reference counts atomically while compensating all acquired holds.
- [ ] T014 [US1] Implement payment URL creation and provider boundary in `nestjs-ecommerce-api/src/modules/orders/payment/payment-provider.service.ts`, using validated configuration from `nestjs-ecommerce-api/src/config/payment.config.ts`.
- [ ] T015 [US1] Expose `POST /orders/checkout` with JWT-protected access and documented response/error schemas in `nestjs-ecommerce-api/src/modules/orders/orders.controller.ts`.
- [ ] T016 [US1] Pass the checkout unit, reservation, and e2e tests in `nestjs-ecommerce-api/src/modules/inventory/inventory-reservation.service.spec.ts`, `nestjs-ecommerce-api/src/modules/orders/orders.service.spec.ts`, and `nestjs-ecommerce-api/test/orders.e2e-spec.ts`.

**Checkpoint**: COD checkout commits stock and confirms once; online checkout returns a pending order/payment URL and independent 15-minute holds without overselling.

## Phase 4: User Story 2 - Complete online payment (Priority: P1)

**Goal**: Verify VNPay/Stripe payment notifications and settle eligible online orders idempotently.

**Independent Test**: Send valid, invalid-signature, amount-mismatch, unsuccessful, duplicate, and late notifications; only a verified success for an eligible pending order commits stock and sets PAID once.

### Tests for User Story 2

- [ ] T017 [P] [US2] Write failing provider adapter tests for VNPay and Stripe signatures, amount/order matching, invalid payloads, and acknowledgement mapping in `nestjs-ecommerce-api/src/modules/orders/payment/payment-provider.service.spec.ts`.
- [ ] T018 [P] [US2] Write failing payment-finalization tests for successful commit, duplicate callbacks, invalid status, amount mismatch, transaction rollback, and late callback handling in `nestjs-ecommerce-api/src/modules/orders/payment/payment-webhook.service.spec.ts`.
- [ ] T019 [P] [US2] Write failing public callback contract tests proving valid provider signatures are required and provider acknowledgements are returned in `nestjs-ecommerce-api/test/orders.e2e-spec.ts`.

### Implementation for User Story 2

- [ ] T020 [US2] Implement provider-specific signed payload verification using the original Stripe request bytes and normalized outcomes in `nestjs-ecommerce-api/src/modules/orders/payment/payment-provider.service.ts` without logging secrets or unredacted sensitive payloads.
- [ ] T021 [US2] Implement transactional PAID transition, Product variant stock decrement, sold-count update, status history, idempotent settlement, and Cart cleanup-pending state for finalized Cart-origin orders in `nestjs-ecommerce-api/src/modules/orders/payment/payment-webhook.service.ts`.
- [ ] T022 [US2] Expose public `POST /orders/webhook/payment` and provider-compatible acknowledgements in `nestjs-ecommerce-api/src/modules/orders/orders.controller.ts`, marking only the callback route public while retaining signature verification.
- [ ] T023 [US2] Pass signature, idempotency, rollback, late-event, and callback e2e tests in `nestjs-ecommerce-api/src/modules/orders/payment/payment-provider.service.spec.ts`, `nestjs-ecommerce-api/src/modules/orders/payment/payment-webhook.service.spec.ts`, and `nestjs-ecommerce-api/test/orders.e2e-spec.ts`.

**Checkpoint**: A provider callback cannot alter inventory or order state unless signature, amount, order, and lifecycle checks all pass.

## Phase 5: User Story 3 - Expire an unpaid order (Priority: P1)

**Goal**: Cancel overdue online orders and release only their own reservation, safely across retries and downtime.

**Independent Test**: Expire one of two orders holding the same SKU and verify that the other order's reservation remains; repeat expiry and recovery processing without additional stock changes.

### Tests for User Story 3

- [ ] T024 [P] [US3] Write failing expiry processor tests for deadline boundaries, payment/expiry races, duplicate runs, partial redis failures, and overdue recovery in `nestjs-ecommerce-api/src/modules/orders/order-expiry.processor.spec.ts`.

### Implementation for User Story 3

- [ ] T025 [US3] Implement a lifecycle-managed expiry/reconciliation processor that queries overdue PENDING orders and retries incomplete inventory settlements in `nestjs-ecommerce-api/src/modules/orders/order-expiry.processor.ts`.
- [ ] T026 [US3] Implement conditional PENDING-to-CANCELLED transition, status history, per-order Redis release, and recovery-safe settlement updates in `nestjs-ecommerce-api/src/modules/orders/order-expiry.service.ts`.
- [ ] T027 [US3] Register and stop the expiry/reconciliation processor with the Orders module lifecycle in `nestjs-ecommerce-api/src/modules/orders/orders.module.ts`, ensuring recovery errors are logged and retries remain possible.
- [ ] T028 [US3] Pass expiry, race, duplicate-run, and redis-recovery tests in `nestjs-ecommerce-api/src/modules/orders/order-expiry.processor.spec.ts` and add end-to-end expiry coverage in `nestjs-ecommerce-api/test/orders.e2e-spec.ts`.

**Checkpoint**: Expired reservations are recovered per order; payment success or repeated expiry cannot double-commit or release stock.

## Phase 6: User Story 4 - Review personal orders (Priority: P2)

**Goal**: Provide paginated customer history and private details for only the authenticated order owner.

**Independent Test**: Seed orders for two users; verify each history is owner-scoped, filtered, newest-first, and paginated, and cross-owner details disclose no order data.

### Tests for User Story 4

- [ ] T029 [P] [US4] Write failing tests for owner-scoped listing, status filters, pagination defaults/validation, and stable newest-first ordering in `nestjs-ecommerce-api/src/modules/orders/orders.query.service.spec.ts`.
- [ ] T030 [P] [US4] Write failing detail authorization tests for owner, administrator, other customer, and missing order outcomes in `nestjs-ecommerce-api/test/orders.e2e-spec.ts`.

### Implementation for User Story 4

- [ ] T031 [US4] Add list query DTO validation and pagination metadata types in `nestjs-ecommerce-api/src/modules/orders/dto/list-orders.dto.ts`.
- [ ] T032 [US4] Implement owner-scoped order history, status filtering, newest-first stable pagination, and private detail authorization in `nestjs-ecommerce-api/src/modules/orders/orders.query.service.ts`.
- [ ] T033 [US4] Expose `GET /orders/my-orders` and `GET /orders/:id` with USER ownership and ADMIN detail access in `nestjs-ecommerce-api/src/modules/orders/orders.controller.ts`.
- [ ] T034 [US4] Pass customer query/detail unit and e2e tests in `nestjs-ecommerce-api/src/modules/orders/orders.query.service.spec.ts` and `nestjs-ecommerce-api/test/orders.e2e-spec.ts`.

**Checkpoint**: Customers can inspect their own history and snapshots; no query or detail path leaks another user's order.

## Phase 7: User Story 5 - Fulfill or cancel an order (Priority: P2)

**Goal**: Let administrators list orders, advance valid fulfillment states, and cancel eligible orders with exactly-once inventory settlement.

**Independent Test**: Use an ADMIN to list orders, advance PAID and CONFIRMED orders through SHIPPING/DELIVERED, and cancel an eligible order; verify status history, stock restoration, and rejection of invalid transitions or non-admin access.

### Tests for User Story 5

- [ ] T035 [P] [US5] Write failing administrator tests for all allowed/forbidden status transitions, history actor/time, cancellation of reserved/committed inventory, and repeated cancellation in `nestjs-ecommerce-api/src/modules/orders/orders.service.spec.ts`.
- [ ] T036 [P] [US5] Write failing administrator list and role-authorization e2e tests in `nestjs-ecommerce-api/test/orders.e2e-spec.ts`.

### Implementation for User Story 5

- [ ] T037 [US5] Implement administrator listing with optional status and pagination in `nestjs-ecommerce-api/src/modules/orders/orders.query.service.ts`.
- [ ] T038 [US5] Implement compare-and-set fulfillment transitions and audit history in `nestjs-ecommerce-api/src/modules/orders/orders.service.ts`.
- [ ] T039 [US5] Implement cancellation settlement for active reservations or committed stock, including exactly-once restoration and manual-refund boundary, in `nestjs-ecommerce-api/src/modules/orders/orders.service.ts`.
- [ ] T040 [US5] Expose `GET /orders` and `PATCH /orders/:id/status` with ADMIN role restrictions in `nestjs-ecommerce-api/src/modules/orders/orders.controller.ts`.
- [ ] T041 [US5] Pass administrator transition, cancellation, inventory restoration, and e2e authorization tests in `nestjs-ecommerce-api/src/modules/orders/orders.service.spec.ts` and `nestjs-ecommerce-api/test/orders.e2e-spec.ts`.

**Checkpoint**: Only administrators manage fulfillment; each accepted state change has an audit entry and inventory changes exactly once.

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Validate the published API contract, operational behavior, and all project quality gates.

- [ ] T042 [P] Keep `specs/003-order-module/contracts/orders.openapi.yaml` synchronized with controller DTOs, `checkoutSource`, provider callback formats, response wrappers, and status codes.
- [ ] T043 [P] Document order lifecycle, payment environment variables, manual refunds, and recovery/monitoring behavior in `nestjs-ecommerce-api/README.md`.
- [ ] T044 Run the race, retry, and 15-minute expiry scenarios in `specs/003-order-module/quickstart.md` against a replica-set MongoDB and Redis test environment; record the measured concurrency outcome.
- [ ] T045 Run `npm run build`, `npm test -- --runInBand`, and `npm run test:e2e -- --runInBand` from `nestjs-ecommerce-api/` and resolve any failures introduced by the Orders feature.
- [ ] T046 Run 100 representative COD/online checkout acceptance trials, measure request submission through persisted order/payment URL response, verify at least 95 finish within 2 minutes, and record results in `specs/003-order-module/quickstart.md`.

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies; creates the module boundary and payment config.
- **Foundational (Phase 2)**: Depends on Setup and feature 002 Product/variant schema (`specs/002-products-module/tasks.md` T006); failing persistence tests T004 precede the Orders-owned Order/snapshot schema changes in T005. Product task T005 imports the InventoryModule scaffold and edits `app.module.ts`; Cart task T003 also registers CartModule there. Apply Order T007 afterward or merge the registrations, preserving Product, Cart, Orders, and Inventory modules. Blocks every story.
- **User Story 1 (Phase 3)**: Depends on Foundational; first independently useful checkout slice.
- **User Story 2 (Phase 4)**: Depends on US1 because it consumes pending orders and reservation settlement.
- **User Story 3 (Phase 5)**: Depends on US1; may proceed in parallel with US2 after the shared reservation/settlement interface is stable.
- **User Story 4 (Phase 6)**: Depends on Foundational and persisted Order data; can proceed in parallel with US2/US3 once the core model is available.
- **Cart integration**: Orders T013/T021 persist source and cleanup state; invoking Cart cleanup and completing the recovery path depends on Cart feature `specs/005-cart-management/tasks.md` T024-T025.
- **User Story 5 (Phase 7)**: Depends on US1 and the settlement rules from US2/US3; uses the query support from US4 where practical.
- **Polish (Phase 8)**: Depends on all stories selected for release.

### User Story Dependencies

- **US1 (P1)**: Foundational only; no dependency on another story.
- **US2 (P1)**: Requires US1-created PENDING orders and reservation state.
- **US3 (P1)**: Requires US1 reservation records; expiry and payment finalization share conditional settlement behavior.
- **US4 (P2)**: Requires the Foundational Order model; independent of payment and fulfillment implementation.
- **US5 (P2)**: Requires US1 inventory state and US2/US3 settlement operations to safely cancel all eligible order states.
- **Products integration**: Product mutation-guard implementation in `specs/002-products-module/tasks.md` T029 depends on the shared Inventory API in T011; Products removal tests and implementation depend on the Order/snapshot schema from T005.

### Within Each User Story

- Write and run the focused tests so they fail before implementation.
- Keep independent test files parallelizable; implement schema/service dependencies before endpoints.
- Complete each story's tests before proceeding to the dependent story.
- Do not mark the story complete if a persistence or Redis failure can return a success-shaped response.

## Parallel Opportunities

- Setup T002 and T003 can run independently from the module scaffold once their target files are established.
- Foundational config registration can proceed separately from Prisma schema work; schema generation waits for the schema task. The failing persistence/schema tests T004 must precede schema changes in T005.
- US1 reservation and checkout tests (T008-T010) can be written in parallel.
- US2 provider-signature, webhook-finalization, and e2e tests (T017-T019) can be written in parallel.
- US4 query and ownership tests (T029-T030) can proceed independently from expiry work after the shared Order schema is available.
- US5 service and e2e tests (T035-T036) can be prepared in parallel.
- OpenAPI and README review tasks (T042-T043) can run in parallel after endpoint behavior stabilizes.
- Checkout duration validation T046 follows working checkout implementation and can run alongside final operational validation.

## Parallel Example: User Story 1

```text
Task: T008 reservation contention/compensation tests in inventory-reservation.service.spec.ts
Task: T009 checkout behavior tests in orders.service.spec.ts
Task: T010 checkout contract tests in test/orders.e2e-spec.ts
```

## Implementation Strategy

### MVP First

1. Complete Setup and Foundational phases, including confirmation of the shared Product variant schema.
2. Complete US1: working COD and online checkout with authoritative snapshots, payment URL creation, atomic stock safety, and compensation.
3. Validate US1 independently with unit and e2e tests, including competing checkouts and partial failure.
4. Add US2 payment finalization and US3 expiry before accepting real online payments.

### Incremental Delivery

1. Setup + Foundational → stable schema, module, and configuration.
2. US1 → checkout works independently for COD and creates pending online orders.
3. US2 + US3 → online payment and reservation lifecycle is safe end to end.
4. US4 → customer history and detail.
5. US5 → administrator fulfillment and cancellation.
6. Polish → contract, operations, and repository-wide gates.

## Notes

- Every task uses the required checkbox, sequential ID, optional `[P]`, required story label for story phases, and exact repository path.
- Redis/MongoDB settlement is not a distributed transaction; tests must cover retry and compensation windows.
- If feature 002's Product schema is absent, stop before adding an Orders-owned Product model and resolve the integration prerequisite with that feature.
