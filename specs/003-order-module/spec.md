# Feature Specification: Order Module

**Feature Branch**: `003-order-module`

**Created**: 2027-01-01

**Status**: Draft

**Input**: Business requirements in `C:\Users\Admin\Desktop\E-Commerce NESTJS DOC\orders_requirements.txt`; clarified COD confirmation, reservation expiry, and refund scope with the requester.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Place an order (Priority: P1)

As a customer, I want to submit an order with a shipping address and payment method so that I can purchase selected products without stock being oversold.

**Why this priority**: Checkout creates the order and is the foundation for every later payment and fulfillment action.

**Independent Test**: Submit valid COD and online-payment checkouts against known variant stock; verify each order contains an immutable item and address snapshot, and that accepted quantities never exceed available stock.

**Acceptance Scenarios**:

1. **Given** a customer submits valid items and a shipping address using COD, **When** checkout succeeds, **Then** the order is confirmed, its stock is committed once, and no payment-provider redirect is returned.
2. **Given** a customer submits a valid online-payment checkout, **When** sufficient stock is available, **Then** a PENDING order is created, its per-order reservation expires after 15 minutes, and the response includes the applicable payment URL.
3. **Given** any requested variant has insufficient available stock, **When** checkout is attempted, **Then** no order is created and all reservations acquired for that checkout are released.
4. **Given** the same SKU appears multiple times in one checkout, **When** quantities are validated, **Then** they are treated as one combined requested quantity for availability and reservation.
5. **Given** product details or prices change after checkout, **When** the customer later views the order, **Then** its item snapshot still shows the values and attributes captured at purchase time.
6. **Given** COD and online checkouts compete for the same remaining stock, **When** either checkout reserves or commits units, **Then** the other checkout cannot consume those reserved units.

### User Story 2 - Complete online payment (Priority: P1)

As a customer, I want a verified payment result to finalize my order so that successful payments become confirmed purchases and unsuccessful or forged notifications cannot alter an order.

**Why this priority**: Online orders must become fulfillable only after an authentic successful payment result.

**Independent Test**: Submit valid, invalid-signature, duplicate, and unsuccessful provider notifications for pending orders; verify only a valid success changes order and inventory state, and repeated notifications do not apply the change twice.

**Acceptance Scenarios**:

1. **Given** an unexpired PENDING order and a valid signed successful payment notification, **When** the notification is processed, **Then** inventory is committed and the order becomes PAID exactly once.
2. **Given** an invalid signature or a notification for a mismatched order amount, **When** the notification is processed, **Then** it is rejected and order and inventory state remain unchanged.
3. **Given** a valid notification is delivered more than once, **When** subsequent copies are processed, **Then** they receive the provider-compatible acknowledgement without committing inventory again.
4. **Given** the order is cancelled, expired, or otherwise no longer PENDING, **When** a late success notification arrives, **Then** it cannot silently mark the order PAID or consume inventory, and the outcome is recorded for operational follow-up.

### User Story 3 - Expire an unpaid order (Priority: P1)

As the system, I want each unpaid online order's reservation to expire independently so that abandoned checkout attempts release only their own stock.

**Why this priority**: Time-bounded reservations prevent abandoned orders from blocking inventory and prevent one order's timeout from releasing another order's stock.

**Independent Test**: Create two pending orders reserving the same SKU at different times, expire one, and verify only its quantity is released; then verify the other remains reserved until its own deadline.

**Acceptance Scenarios**:

1. **Given** a PENDING online order reaches its 15-minute expiry, **When** expiry processing runs, **Then** the order becomes CANCELLED and only its reservation is released.
2. **Given** payment succeeds before expiry, **When** expiry processing later encounters the order, **Then** the paid order and committed inventory are unchanged.
3. **Given** expiry processing is retried or runs more than once, **When** the same reservation is encountered, **Then** stock is released at most once.
4. **Given** the expiry worker is temporarily unavailable, **When** it resumes, **Then** overdue PENDING orders are safely identified and expired without affecting newer reservations.

### User Story 4 - Review personal orders (Priority: P2)

As a customer, I want to browse my order history and inspect an order I own so that I can check its items, delivery details, payment method, and current status.

**Why this priority**: Customers need access to their own purchase records after checkout.

**Independent Test**: Create orders for two customers and verify each customer sees only their own paginated history and cannot inspect the other customer's order.

**Acceptance Scenarios**:

1. **Given** a customer has orders with different statuses, **When** they request their order history with optional status and pagination, **Then** only their orders are returned newest first with accurate pagination metadata.
2. **Given** a customer requests an order they own, **When** the order is found, **Then** the full saved address, payment method, item snapshots, and status history are returned.
3. **Given** a customer requests another customer's order, **When** access is checked, **Then** the request is denied and no order details are disclosed.
4. **Given** an invalid page, limit, or status filter is supplied, **When** history is requested, **Then** the request is rejected with a clear validation error.

### User Story 5 - Fulfill or cancel an order (Priority: P2)

As an administrator, I want to review all orders, update eligible fulfillment statuses, and cancel eligible orders so that I can manage delivery while keeping inventory accurate.

**Why this priority**: Administration is needed to move accepted purchases through delivery and resolve cancellations.

**Independent Test**: As an administrator, list and inspect orders, advance paid and COD-confirmed orders through shipping and delivery, and cancel an eligible order; verify unauthorized users cannot make changes and inventory is restored at most once.

**Acceptance Scenarios**:

1. **Given** an administrator requests orders with optional status and pagination, **When** the request succeeds, **Then** all matching orders are returned newest first with pagination metadata.
2. **Given** an order is PAID or CONFIRMED, **When** an administrator advances it to SHIPPING and then DELIVERED, **Then** only the allowed next transition is accepted and each transition is recorded.
3. **Given** an eligible order has committed inventory, **When** an administrator cancels it, **Then** the order becomes CANCELLED and the committed inventory is restored exactly once.
4. **Given** an online order has already been paid, **When** an administrator cancels it, **Then** the cancellation restores inventory but does not initiate a payment-provider refund; refund handling is outside this module and remains a manual external process.
5. **Given** an administrator attempts an invalid transition or a regular customer attempts an administrator action, **When** the operation is requested, **Then** it is rejected without changing the order or inventory.

### Edge Cases

- Two concurrent checkouts compete for the last available units of the same SKU.
- The same SKU occurs more than once in a checkout, or a request contains a non-positive quantity or unknown SKU.
- A multi-item checkout reserves some SKUs but fails to reserve another; the partial reservations must be compensated.
- Multiple orders reserve one SKU; an individual reservation expires or is cancelled without removing other active reservations.
- A payment notification races with expiry or administrator cancellation; exactly one valid state transition may commit.
- A Cart-originated order is distinct from a direct explicit-items order; only the former may clear matching cart entries after finalization.
- Redis is unavailable after a Cart-originated order has committed but before cart cleanup finishes; the order remains successful and cleanup stays retryable.
- The same provider notification is retried, has an invalid signature, refers to an unknown order, or reports an amount different from the order total.
- A provider callback arrives after the order expired or was cancelled.
- Redis or MongoDB is temporarily unavailable during reservation, order persistence, payment finalization, cancellation, or expiry processing; no success response may imply uncommitted state.
- A customer requests a nonexistent order or another customer's order; no private order details are disclosed.
- An administrator attempts to cancel an order that is already DELIVERED or to move an order backward in its lifecycle.
- COD checkout confirmation, online payment completion, administrative cancellation, and expiry are retried; stock changes must remain idempotent.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST allow an authenticated USER to create an order through checkout with a shipping address, supported payment method, and one or more variant SKU quantities.
- **FR-002**: Checkout MUST validate that each SKU exists, quantities are positive integers, and the requested combined quantity for a SKU does not exceed available stock after accounting for all active reservations; insufficient stock MUST return HTTP 400, and an unsuccessful checkout MUST NOT leave a partial order or partial reservation.
- **FR-003**: The system MUST reserve online-payment quantities atomically against available stock and keep a separate reservation record for each order with a 15-minute expiry; shared per-SKU reserved totals MUST only be reduced by the quantity belonging to the reservation being released. COD checkout MUST use the same atomic availability coordination while its immediate inventory transaction is in progress, then settle its temporary hold.
- **FR-004**: A successful online checkout MUST create a PENDING order with a unique order code, expiry time, immutable item and shipping-address snapshots, and a payment URL appropriate to its selected provider.
- **FR-005**: A successful COD checkout MUST confirm the order immediately, atomically commit its stock changes, and create no external payment URL. COD confirmation MUST use an order state that distinguishes confirmed-but-not-yet-collected payment from PAID.
- **FR-006**: Each order item MUST preserve the product and variant identifiers, SKU, product name, unit price, quantity, and purchase-time attributes; the order total MUST be derived from the accepted purchase prices and quantities.
- **FR-007**: The system MUST support COD, VNPay, and Stripe as payment methods. Provider credentials and signing secrets MUST be supplied through validated runtime configuration and MUST NOT be included in source or returned to clients.
- **FR-008**: The public payment-notification endpoint MUST verify the selected provider's signature and order amount before processing a result. Invalid or mismatched notifications MUST NOT change order or stock state.
- **FR-009**: A valid successful notification for an eligible PENDING online order MUST atomically commit inventory changes and transition it to PAID. Duplicate notifications MUST be idempotent and MUST NOT decrement inventory more than once.
- **FR-010**: Expiry processing MUST transition overdue PENDING orders to CANCELLED and release only their own reservations. Expiry and release operations MUST be safe to retry and MUST NOT release a paid, confirmed, or already-cancelled order's stock.
- **FR-011**: A USER MUST be able to list only their own orders, optionally filter by status, paginate results, and receive newest-first ordering and accurate pagination metadata.
- **FR-012**: A USER MUST be able to view full details only for orders they own; an ADMIN MUST be able to view any order. Requests for another user's order MUST be forbidden without disclosing its contents.
- **FR-013**: An ADMIN MUST be able to list all orders with optional status filtering and pagination, and MUST be able to advance eligible PAID or CONFIRMED orders through SHIPPING to DELIVERED.
- **FR-014**: An ADMIN MUST be able to cancel eligible, not-yet-delivered orders. Cancellation MUST atomically restore previously committed inventory exactly once or release the order's active reservation, as appropriate to the order's state.
- **FR-015**: Administrative cancellation of a paid online order MUST NOT initiate a payment refund in this feature; refund processing is a manual external responsibility.
- **FR-016**: Every accepted order status transition MUST be recorded with its prior and resulting status, time, and actor or system source. Invalid or backward transitions MUST be rejected without partial changes.
- **FR-017**: The checkout, payment, expiry, and cancellation flows MUST preserve inventory consistency across concurrent requests, retries, and failures; an error MUST NOT be returned as success when required persistence or stock operations did not complete.
- **FR-018**: Protected user and administrator routes MUST enforce the corresponding ownership and role permissions; the signed payment notification is public but MUST require provider signature verification.
- **FR-019**: Order endpoints MUST be documented with their request fields, successful response shapes, validation errors, authorization outcomes, and provider-compatible notification acknowledgements.
- **FR-020**: Checkout MUST accept an optional `checkoutSource` of `DIRECT` or `CART`, defaulting to `DIRECT` when omitted, and persist the source on the Order. Only `CART` orders may trigger Cart cleanup.
- **FR-021**: When a Cart-originated order is finalized, Orders MUST persist cleanup as pending before attempting Cart cleanup, mark it complete after success, and retry pending cleanup through its recovery worker. Cleanup failure MUST NOT reverse or report a committed order as failed; direct, pending, expired, failed, and cancelled orders MUST NOT trigger cleanup.

### Key Entities *(include if feature involves data)*

- **Order**: A customer's purchase with unique order code, owner, saved address, payment method, total, status, checkout source, Cart-cleanup state, timestamps, item snapshots, and expiry when awaiting online payment.
- **Order Item Snapshot**: A line item with product and variant references plus the purchase-time SKU, name, unit price, quantity, and attributes; it remains readable if the source product later changes or is removed.
- **Inventory Reservation**: A per-order, per-SKU temporary allocation with quantity, expiry, and release/commit state; it coexists with aggregate reserved quantity per SKU and can be settled idempotently.
- **Order Status History**: An ordered record of state changes identifying prior and resulting states, timestamp, and initiating administrator, customer, payment provider, or system process.
- **Shipping Address Snapshot**: The recipient name, phone, street, and city captured at checkout and retained with the order.
- **Payment Notification**: A provider message whose signature, referenced order, amount, and outcome are validated before an eligible order can be finalized.

## Constitution Alignment *(mandatory)*

- **Architecture**: Order lifecycle behavior belongs in the Orders module; Orders may consume Cart's exported cleanup API, while Cart never imports Orders. Shared Prisma and Redis access stays in existing infrastructure modules.
- **Persistence**: Order snapshots, status history, inventory settlement, checkout source, and pending Cart-cleanup state must be persisted through Prisma/MongoDB. Multi-record state changes require replica-set transactions, with explicit compensation/reconciliation for Redis operations that cannot share a MongoDB transaction.
- **Security**: Checkout and customer history require JWT authentication; order ownership is enforced for detail reads; administrator operations use the existing role authorization; payment notifications are public only with valid provider signatures and amount checks.
- **Redis**: Online stock holds use atomic reservation updates keyed by SKU and separate per-order expiry records for 900 seconds. Release/commit is per reservation and idempotent; Cart cleanup is idempotent, only for explicit Cart-origin orders, and retried from persisted pending state after finalization.
- **API Contract**: Endpoints use `/api/v1`, validated DTOs, Swagger, existing response/error conventions, explicit user/admin/public access, and provider-compatible callback responses.
- **Testing**: Tests cover failing-first reservation and compensation, concurrent SKU contention, payment signatures and idempotency, expiry races, ownership, role checks, valid and invalid state transitions, exact stock restoration, and Cart cleanup source/retry behavior.
- **Operations**: Provider secrets are validated configuration; expiration recovery, rejected signatures, callback retries, compensation failures, Cart cleanup retries, and status changes must be observable. Existing MongoDB replica-set and Redis Docker dependencies remain required.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Across 1,000 simultaneous purchase attempts competing for a fixed SKU quantity, accepted orders never exceed the quantity available for sale.
- **SC-002**: 100% of online reservations are released or committed no later than their first successful processing after the 15-minute expiry or payment outcome; repeated processing never changes stock more than once.
- **SC-003**: 100% of order details returned to a customer belong to that authenticated customer; unauthorized and cross-customer requests disclose no order contents.
- **SC-004**: 100% of valid successful payment notifications finalize an eligible order at most once, while invalid-signature and amount-mismatch notifications produce no order or stock changes.
- **SC-005**: At least 95 of 100 representative acceptance trials complete a valid COD checkout or begin online checkout within 2 minutes, measured from submitting the checkout request until receiving the persisted order response/payment URL; exclude provider-hosted payment time.
- **SC-006**: 100% of accepted order lifecycle transitions have a corresponding status-history entry and exactly the required inventory settlement.
- **SC-007**: 100% of finalized Cart-originated orders either complete Cart cleanup or remain durably marked for retry; direct orders never trigger cleanup.

## Assumptions

- Checkout accepts explicit line items; reading directly from a Redis cart is not required. A request may set `checkoutSource: CART` only when items came from the user's Cart; omitted `checkoutSource` is `DIRECT`, and direct orders never trigger Cart cleanup.
- Only online payment methods create 15-minute holds and begin as PENDING. COD is confirmed at checkout, inventory is committed then, and payment collection is due on delivery; CONFIRMED is distinct from PAID.
- Online reservations are stored per order and per SKU with their own expiration. The Redis per-SKU aggregate is not assigned a single expiry that could prematurely release another order's reservation.
- COD participates in the same short-lived atomic availability coordination as online checkout while its inventory transaction commits, preventing it from consuming units already held for online payment. COD has no 15-minute pending-payment state; its temporary checkout hold is settled immediately.
- Provider-specific signing and callback formats are handled by provider-specific validation; the exact provider response acknowledgement follows each provider's documented contract.
- A valid payment callback arriving after expiration or cancellation is not allowed to recreate or charge an order automatically; it is surfaced for operational/manual follow-up.
- Administrator cancellation is allowed before DELIVERED. A paid order's inventory is restored, but the module does not call provider refund APIs; refunds are handled manually outside this feature.
- Customer and administrator list endpoints use page 1 and limit 10 by default, reject non-positive pagination values, and sort newest first with a stable tie-breaker.
- Order history is independent of future changes or deletion of products because line-item snapshots are authoritative for customer display.
- Product `soldCount` is a gross committed-sales counter: it increases when payment is verified or COD is confirmed and is not decremented by an administrative cancellation, which restores physical stock only.
- Order item snapshots use the shared Product contract names `sku` and `variantAttributes`, alongside `productId`, `productName`, `unitPrice`, and `quantity`.
- Existing authentication, role guards, Prisma/MongoDB, Redis, global validation, and response/error conventions are reused. Existing product/variant stock representation may need a coordinated schema change before this module can be implemented.
