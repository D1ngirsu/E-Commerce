# Feature Specification: Cart Management

**Feature Branch**: `005-cart-management`

**Created**: 2027-01-01

**Status**: Draft

**Input**: Business requirements in `C:\Users\Admin\Desktop\E-Commerce NESTJS DOC\cart_requirements.txt`; aligned with Products module `002` and Orders module `003`.

## Clarifications

### Session 2027-01-01

- Q: What should happen if Redis cart cleanup fails after an order commits? → A: Persist cleanup-pending state with the finalized order and retry through the Orders recovery worker; never report the committed order as failed.
- Q: How does Orders know a finalized order originated from Cart? → A: Persist `checkoutSource` (`DIRECT` or `CART`); only orders with `checkoutSource=CART` trigger cleanup, and omitted source means `DIRECT`.
- Q: How should GET handle a line whose Product becomes unavailable? → A: Retain it as unavailable with only productId/SKU/quantity, redact Product details, exclude it from totals, and allow explicit removal.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Review the current cart (Priority: P1)

As an authenticated customer, I want to view my cart with current product and variant information so that I can review current prices and totals before ordering.

**Why this priority**: A cart is useful only when customers can inspect its current contents and price them with authoritative catalog data.

**Independent Test**: Add several valid variants, change a product price, then retrieve the cart and verify current prices, line totals, grand total, and owner isolation.

**Acceptance Scenarios**:

1. **Given** a customer has no cart entries, **When** they retrieve the cart, **Then** they receive an empty item list and a total price of zero.
2. **Given** a customer has valid cart entries, **When** they retrieve the cart, **Then** each available item contains current product/variant details, quantity, current unit price, and subtotal, with a total equal to the sum of available subtotals.
3. **Given** a product price changes after it was added, **When** the customer retrieves the cart, **Then** the current price is used and no saved cart price overrides it.
4. **Given** an item now refers to an unpublished or removed product, a missing variant, or insufficient stock, **When** the cart is retrieved, **Then** the item is marked unavailable, contributes zero to the total, remains removable, and does not expose unpublished product details.
5. **Given** two customers have different carts, **When** either retrieves their cart, **Then** they receive only the cart associated with their own authenticated identity.

### User Story 2 - Add or change a cart quantity (Priority: P1)

As an authenticated customer, I want to set the quantity of a published product variant so that my cart reflects the amount I intend to purchase.

**Why this priority**: Adding and changing quantities is the core cart action and must reject unavailable or insufficient inventory without corrupting existing entries.

**Independent Test**: Add a published variant, set a different valid quantity, attempt an over-stock quantity, then set zero and verify the resulting cart and Redis state.

**Acceptance Scenarios**:

1. **Given** a published product has a matching SKU and sufficient stock, **When** the customer submits a positive integer quantity, **Then** that exact quantity replaces the cart field value.
2. **Given** the same product and SKU are already in the cart, **When** the customer submits a new positive quantity, **Then** it replaces rather than increments the existing quantity.
3. **Given** the product is missing or unpublished, or the SKU does not belong to it, **When** the customer tries to add it, **Then** the request fails and the cart remains unchanged.
4. **Given** a requested positive quantity exceeds current product stock, **When** the customer updates the cart, **Then** the request fails with HTTP 400 and the prior cart quantity remains unchanged.
5. **Given** quantity is zero or negative, **When** the customer submits it through the add/update operation, **Then** the matching cart field is removed.
6. **Given** the customer submits a non-integer quantity or malformed product/SKU identifiers, **When** the request is validated, **Then** it is rejected without changing the cart.

### User Story 3 - Remove items or clear the cart (Priority: P1)

As an authenticated customer, I want to remove one variant or clear my cart so that I can discard items I no longer intend to buy.

**Why this priority**: Customers need explicit control over cart contents, including items that later become unavailable.

**Independent Test**: Remove an existing and a missing field, clear a non-empty cart, and verify an empty result without affecting another customer's cart.

**Acceptance Scenarios**:

1. **Given** the customer has a cart item, **When** they delete its product/SKU pair, **Then** only that field is removed and the remaining cart details and total are returned.
2. **Given** the requested field is absent, **When** the customer deletes it, **Then** the operation succeeds idempotently and the cart remains unchanged.
3. **Given** removing an item leaves no fields, **When** the operation completes, **Then** the empty Redis cart key is deleted.
4. **Given** the customer requests a full clear, **When** the operation succeeds, **Then** only that customer's cart is deleted and a clear confirmation is returned.

### User Story 4 - Finalize an order from cart contents (Priority: P1)

As a customer, I want the cart to be cleared only after my order has successfully finalized so that failed, expired, or still-pending checkouts do not discard my selections.

**Why this priority**: Cart cleanup is part of the checkout lifecycle and must not happen before the Orders module has durably accepted the purchase.

**Independent Test**: Verify that a failed checkout and an unpaid online order retain the cart, while a finalized COD or paid online order clears the purchased cart contents without deleting cart edits made after checkout.

**Acceptance Scenarios**:

1. **Given** checkout fails or an online order is still pending, **When** the cart is read, **Then** its contents remain.
2. **Given** a checkout explicitly identifies itself as Cart-originated and COD commits successfully or online payment is verified successfully, **When** Orders finalizes that order, **Then** Orders invokes the Cart module's public cleanup operation for that user's purchased cart.
3. **Given** the customer changed cart fields after submitting checkout, **When** the submitted order later finalizes, **Then** cleanup removes only fields whose product/SKU and quantity still match the submitted cart snapshot; newer or changed fields remain.
4. **Given** cleanup is retried, **When** the same submitted snapshot is processed again, **Then** cleanup is idempotent and does not remove changed cart fields.
5. **Given** Redis is unavailable after the order is committed, **When** cart cleanup fails, **Then** Orders records cleanup as pending, retries it through recovery processing, and keeps the order successful.
6. **Given** a direct explicit-items checkout has no Cart-origin indicator, **When** its order finalizes, **Then** no Cart cleanup occurs even if the user's Cart contains matching fields.

### Edge Cases

- Redis is unavailable during a read or mutation; the operation must not return a success-shaped empty cart.
- Product lookup fails while Redis contains cart fields; no field is silently discarded.
- A cart entry refers to an unpublished product, deleted product, removed SKU, or quantity now above stock.
- A hash field or quantity is malformed; the invalid entry is not used to calculate a price or total and an observable error is produced.
- Concurrent add/update/remove operations occur for the same user's cart.
- A cart expires between requests or a successful mutation races with key expiration.
- A checkout finalizes after the customer changed cart contents.
- Redis becomes unavailable after order finalization but before the Cart cleanup finishes.
- Product stock decreases after an item is added; checkout remains authoritative and may reject/reserve less than the cart requested.
- A user attempts to access or clear another user's cart by supplying a different identity.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Every Cart endpoint MUST require a valid authenticated USER. The cart owner MUST be derived from the authenticated identity; callers MUST NOT choose a user ID in the request.
- **FR-002**: The system MUST provide `GET /api/v1/cart`, returning the authenticated user's items and current total. An empty cart MUST return `items: []` and `totalPrice: 0`.
- **FR-003**: The system MUST store each cart as a Redis hash under `cart:<userId>`, with each field formed as `<productId>:<sku>` and each value a positive integer quantity represented as a string. Cart data MUST NOT be persisted to MongoDB.
- **FR-004**: The system MUST provide `POST /api/v1/cart/items` accepting `productId`, `sku`, and integer `quantity`. A positive quantity MUST set/replace that exact field; zero or a negative integer MUST remove the field.
- **FR-005**: Before setting a positive quantity, the system MUST verify through the Products module that the product exists, is published, contains the SKU, and has stock at least equal to the requested quantity. An invalid/unavailable product or SKU MUST be rejected without changing the cart; insufficient stock MUST return HTTP 400.
- **FR-006**: Cart storage MUST contain no price or product snapshot. Each read MUST obtain current product and variant display data and price from the Products module; line subtotal MUST equal current unit price multiplied by quantity.
- **FR-007**: A cart read MUST retain and mark a line unavailable when its product is no longer published or available, its SKU no longer exists, or current stock is below the stored quantity. Such a line MUST expose only its product ID, SKU, and quantity, MUST remain removable, MUST NOT expose unpublished product details, and MUST contribute zero to `totalPrice`; available lines alone contribute their subtotals.
- **FR-008**: The system MUST provide `DELETE /api/v1/cart/items/:productId/:sku`, removing only that user's matching field and returning the refreshed cart. Deleting a missing field MUST be idempotent.
- **FR-009**: The system MUST provide `DELETE /api/v1/cart`, deleting only the authenticated user's entire cart and returning a clear confirmation.
- **FR-010**: A non-empty cart hash MUST have a 30-day TTL (2,592,000 seconds). Successful item mutations MUST refresh this TTL; reads MUST NOT extend it. When the last field is removed, the key MUST be deleted.
- **FR-011**: Redis mutations that update/delete a field and refresh/delete its key MUST behave atomically with respect to the hash and TTL. Failed product validation MUST leave the hash and TTL unchanged.
- **FR-012**: Cart-to-order transfer MUST use the explicit item data accepted by Orders, which remains authoritative for current prices and inventory reservations. Orders MUST persist `checkoutSource` as `CART` or `DIRECT`; omitted source MUST default to `DIRECT`. Only orders with `checkoutSource=CART` may trigger cleanup, and only after successful COD finalization or verified online payment; failed, expired, pending, and direct orders MUST NOT trigger cleanup.
- **FR-013**: Order-triggered cleanup MUST compare the submitted cart snapshot atomically and remove only unchanged purchased fields, preserving items added or changed after checkout. Repeated cleanup MUST be idempotent.
- **FR-014**: Redis and Products-module failures MUST be observable and MUST NOT be converted into a successful empty cart or false mutation success.
- **FR-015**: Cart routes and responses MUST be documented with input validation, authentication, and error outcomes, and MUST preserve existing `/api/v1`, DTO validation, and response/error conventions.
- **FR-016**: For a finalized Cart-originated order, Orders MUST persist a pending Cart-cleanup state and retry cleanup through its recovery worker until complete. A cleanup failure MUST NOT reverse or report a committed order as failed; Cart cleanup MUST remain idempotent across retries.

### Key Entities

- **Cart**: A user's ephemeral collection of variant quantities; keyed by the authenticated user and expired after inactivity.
- **Cart Item**: A product ID, SKU, and positive quantity in the cart hash; display details and price are hydrated from the Products module and are not persisted in the cart.
- **Cart Snapshot for Cleanup**: The product/SKU/quantity pairs submitted for an order, used only to avoid deleting fields that changed after checkout.
- **Cart-Originated Order**: An Orders-owned explicit checkout source persisted with the order; direct orders do not trigger Cart cleanup.
- **Cart Cleanup State**: An Orders-owned durable state indicating whether cleanup after a finalized Cart-originated order is pending or complete; it is not stored in the Cart hash.

## Constitution Alignment

- **Architecture**: Cart behavior belongs in a dedicated Cart module. Cart depends on the Products module for published product/variant validation and current display data. Orders may depend on Cart's exported cleanup API after finalization; Cart MUST NOT import Orders, preventing a circular module dependency.
- **Persistence**: Cart state exists only in Redis; no Prisma model or MongoDB write is introduced. Product details are read through the Products module's internal contract.
- **Security**: All cart endpoints use JWT authentication and scope solely to the authenticated USER; no client-supplied user identifier is trusted.
- **Redis**: Preserve `cart:<userId>` hash fields `<productId>:<sku>`, quantity string values, and 30-day mutation-refreshed TTL. Do not mix cart keys with inventory lock, token, or product-cache namespaces.
- **API Contract**: Endpoints use `/api/v1`, DTO validation, Swagger, and existing response/error conventions.
- **Testing**: Tests cover user isolation, current prices, stock validation, stale product/variant behavior, mutation/TTL atomicity, Redis failures, and order-cleanup races.
- **Operations**: Reuse the existing Redis service and validated connection. Log cart hydration/cleanup failures without logging access tokens or sensitive customer data; add no new service dependency or environment secret.

## Success Criteria

### Measurable Outcomes

- **SC-001**: In a 1,000-operation representative cart-write benchmark on a warm Redis connection, at least 950 item add/update/remove operations complete in under 5 ms after product validation, excluding MongoDB lookup, HTTP serialization, and client/network time.
- **SC-002**: 100% of authorization tests confirm a user can read or mutate only their own cart.
- **SC-003**: 100% of cart reads use the current Products price, and unavailable lines never inflate the returned total.
- **SC-004**: Every non-empty cart has a 30-day expiry refreshed by successful item mutations, and empty carts leave no Redis key.
- **SC-005**: 100% of failed, expired, pending, or direct checkouts leave cart contents unchanged; finalized Cart-originated orders preserve all cart fields changed after the submitted snapshot.
- **SC-006**: 100% of simulated post-commit Redis cleanup failures for Cart-originated orders remain recoverable from persisted Orders state and complete after a successful recovery attempt without changing the order's successful status.

## Assumptions

- A positive quantity is an absolute target, not an increment; this follows the specified `HSET` behavior.
- Any integer quantity less than or equal to zero means remove the matching field; non-integer values are invalid.
- A product that has become unavailable remains as a removable cart line marked unavailable; no price is exposed for it and it is excluded from totals.
- Cart availability reflects current Product publication, SKU, and committed stock. Orders remains authoritative for active reservations and final inventory availability.
- The frontend reads the cart and submits explicit `productId`, `sku`, and `quantity` lines to Orders; the Orders module revalidates them before checkout.
- Cart-originated checkout is explicitly marked in the Orders request; omitted source means direct checkout. Orders persists the source and imports the Cart module's one-way cleanup API. Cleanup compares the checkout snapshot so a later cart edit is not lost; Cart does not create orders or call Orders.
- If Redis cleanup fails after an order has committed, Orders persists pending cleanup state and retries through its recovery worker; the order remains successful. Cart operations themselves return an explicit error when Redis is unavailable.
- Mutating an existing non-empty cart refreshes TTL; a GET does not extend inactivity lifetime.
