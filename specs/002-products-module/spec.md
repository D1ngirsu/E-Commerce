# Feature Specification: Products Module

**Feature Branch**: `002-products-module`

**Created**: 2026-12-16

**Status**: Draft

**Input**: Product requirements from `C:\Users\Admin\Desktop\E-Commerce NESTJS DOC\products_requirements.txt`; scope: product catalog and variant management.

## Clarifications

### Session 2026-12-16

- Q: Should Products introduce Category and order-reference persistence because those models do not exist? → Category ownership follows module 004; isolated implementation may use only a temporary minimum Category fallback for existence validation. Add only order-reference persistence required for product-safe removal; do not add category-management or checkout/order APIs.
- Q: What should SC-001 measure? → Working acceptance rule: with no concurrent benchmark traffic, run 1,000 sequential warm-cache detail calls; time the product-detail service from before Redis lookup through cached-payload decoding; at least 950 calls must take under 5 ms. Exclude authorization, HTTP serialization, client/network latency, and database misses; record runtime and environment.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Discover products (Priority: P1)

As a guest or customer, I want to browse, search, filter, sort, and page through the published catalog so that I can find products that meet my needs.

**Why this priority**: Product discovery is the primary entry point to the catalog and provides value without requiring an account.

**Independent Test**: Seed published and unpublished products across categories and price ranges; verify that a guest can search and refine a paginated result set without seeing unpublished products.

**Acceptance Scenarios**:

1. **Given** published products in multiple categories, **When** a guest requests the catalog with a category, search term, price bounds, sort order, page, and limit, **Then** the response contains only products matching all supplied filters in the requested order and includes total, page, limit, and totalPages.
2. **Given** both published and unpublished products match a query, **When** a guest or regular customer browses the catalog, **Then** only published products are returned.
3. **Given** a valid catalog request without pagination values, **When** a guest requests the catalog, **Then** page 1 and a limit of 10 are used.
4. **Given** a page beyond the available results, **When** a guest requests that page, **Then** the response contains an empty product list and accurate pagination metadata.
5. **Given** invalid pagination, price bounds, or sort values, **When** a guest requests the catalog, **Then** the request is rejected with a clear validation error.

### User Story 2 - Inspect product details (Priority: P1)

As a guest or customer, I want to open a product by its readable address and see its description, images, category, and variants so that I can decide what to buy.

**Why this priority**: Product details and variant availability are necessary to make an informed purchase decision.

**Independent Test**: Request a published product by slug and verify its complete details, category, and variants; repeat the request and verify it remains current after a product update.

**Acceptance Scenarios**:

1. **Given** a published product with a category and variants, **When** a guest requests its slug, **Then** the response includes the product details, category, and all variants.
2. **Given** an unknown slug or an unpublished product, **When** a guest or regular customer requests its details, **Then** the request returns not found.
3. **Given** an unpublished product, **When** an administrator requests its details, **Then** the product is available to that administrator.
4. **Given** a product-detail result has been cached, **When** it is requested again before expiry and no product change has occurred, **Then** the cached result is returned within the specified cached-response target.

### User Story 3 - Create and update products (Priority: P2)

As an administrator, I want to create products and update their descriptions, pricing, images, categories, publication state, and variants so that the catalog stays accurate.

**Why this priority**: Administrators need to maintain accurate catalog information after customers can discover it.

**Independent Test**: As an administrator, create a product with valid variants, update its name and product data, and verify uniqueness rules, generated slug, and the details visible to customers.

**Acceptance Scenarios**:

1. **Given** valid product details, an existing category, and unique SKUs, **When** an administrator creates a product, **Then** it is created with a slug derived from its name, is published by default, and has sold count and average rating initialized to zero.
2. **Given** a duplicate slug, a missing category, or repeated SKUs within the request or catalog, **When** an administrator creates or updates a product, **Then** the change is rejected without creating or partially updating the product.
3. **Given** an existing product, **When** an administrator updates one or more supported fields, **Then** only the supplied fields are changed and the response reflects the saved product.
4. **Given** an administrator changes a product name to one that produces a unique slug, **When** the update succeeds, **Then** the new slug is canonical and requests for the former slug receive HTTP 308 Permanent Redirect with `Location` set to `/api/v1/products/{current-slug}`.
5. **Given** a product detail has been cached, **When** an administrator changes its price, variants, publication state, or other details, **Then** subsequent detail requests reflect the change immediately.
6. **Given** a guest, regular customer, or unauthenticated caller, **When** they attempt to create or update a product, **Then** the operation is denied and product data remains unchanged.
7. **Given** a customer or administrator consults the product-operation documentation, **When** they review a supported operation, **Then** its required information, expected successful outcome, and possible failure outcomes are documented.

### User Story 4 - Remove or hide products (Priority: P2)

As an administrator, I want to remove a product from sale while preserving any order history that depends on it so that discontinued products do not corrupt past purchases.

**Why this priority**: Catalog cleanup is necessary, but must not compromise existing order records.

**Independent Test**: Remove one product referenced by an order and one with no order references; verify the former is hidden and the latter is deleted, and neither remains available to customers.

**Acceptance Scenarios**:

1. **Given** a product referenced by an order, **When** an administrator removes it, **Then** it is unpublished, retained for order history, and no longer visible to regular customers.
2. **Given** a product with no order references, **When** an administrator removes it, **Then** it is deleted and subsequent detail requests return not found.
3. **Given** a product detail has been cached, **When** an administrator removes or hides the product, **Then** its cached detail is invalidated and customers cannot retrieve stale published details.
4. **Given** a nonexistent product identifier, **When** an administrator updates or removes it, **Then** the operation returns not found.

### Edge Cases

- A product has no variants, or a variant has optional image or dynamic attributes; valid product data remains viewable.
- A request supplies only one price bound, equal minimum and maximum bounds, or no matching price; filtering uses inclusive bounds and no matches return an empty list.
- Search terms contain leading/trailing whitespace or differ in letter case; matching is not affected by surrounding whitespace or case.
- A slug changes while a former slug is cached; neither address may expose stale product data.
- A variant SKU is repeated in another product or repeated within the same request; the mutation is rejected.
- A category is deleted or unavailable after a product has been created; product reads and attempted category changes return a clear outcome without silently assigning a different category.
- An administrator attempts to remove a product while order references exist; the order history remains intact.
- When checkout is integrated, an administrator's SKU or stock update for a variant with an active reservation is rejected with HTTP 409 Conflict; the inventory-owned guard and update must be coordinated atomically.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The product catalog MUST be available to guests and regular customers without requiring sign-in.
- **FR-002**: The catalog MUST support filtering by category, inclusive minimum and maximum price, and a search term matching product name or description.
- **FR-003**: The catalog MUST support pagination with defaults of page 1 and limit 10, and return the total result count, current page, limit, and total page count.
- **FR-004**: The catalog MUST support sorting by creation time, price, sold count, or average rating. Page and limit MUST be positive integers, minimum price MUST NOT exceed maximum price, and unsupported sort values MUST be rejected.
- **FR-005**: Guests and regular customers MUST see only published products in catalog results and product details; administrators MUST be able to inspect unpublished products.
- **FR-006**: Product details MUST be addressable by a unique readable slug and include the product description, images, category, and variants.
- **FR-007**: Product-detail information MUST meet the response-time target in SC-001 and return not found for missing products or unpublished products requested by non-administrators.
- **FR-008**: Only administrators MUST be able to create, update, publish, unpublish, or remove products; unauthorized attempts MUST leave product data unchanged.
- **FR-009**: Product creation MUST accept a name, description, base price, image URLs, existing category, and zero or more variants; it MUST generate a unique slug from the name and initialize publication state to published, sold count to zero, and average rating to zero.
- **FR-010**: Each variant MUST support a unique SKU, price, available stock, dynamic attributes, and an optional image. A SKU MUST NOT be shared by two variants, including variants belonging to different products.
- **FR-011**: Product creation and updates MUST validate fields and reject negative prices, negative or non-integer stock, invalid image URLs/values, and malformed variant data with HTTP 400. A nonexistent Category SHALL be reported as HTTP 404 if a referenced resource cannot be found. SKU and slug uniqueness are specified exclusively in FR-010 and FR-012.
- **FR-012**: Product creation and updates MUST atomically reject duplicate slugs and SKU violations specified by FR-010 with HTTP 409. Product updates MUST change only supplied supported fields; a changed name MUST produce a unique updated slug and an HTTP 308 redirect alias from the former slug.
- **FR-013**: Any product update or removal MUST invalidate cached detail data for the affected slug or slugs so subsequent requests cannot return stale content.
- **FR-014**: Removing a product referenced by an order MUST unpublish and retain it; removing a product not referenced by an order MUST delete it.
- **FR-015**: Successful creation, updates, and removals MUST be clearly confirmed to the administrator; failed operations MUST communicate an actionable validation, authorization, conflict, or not-found outcome.
- **FR-016**: Product operations MUST have clear documentation of the information administrators and customers can provide and the outcomes they can expect.
- **FR-017**: After a successful product slug rename, every former slug MUST resolve via HTTP 308 Permanent Redirect to `/api/v1/products/{current-slug}`. Multiple renames SHALL resolve aliases directly to the current live slug (not via a redirect chain), and a former slug SHALL NOT redirect if it collides with or becomes a live slug.
- **FR-018**: Product SKU or stock mutations MUST use the shared Inventory coordination boundary. A mutation MUST return HTTP 409 while that SKU has an active reservation and MUST prevent a new reservation from racing the mutation; Products MUST NOT read or write inventory reservation keys directly.

### Key Entities *(include if feature involves data)*

- **Product**: A catalog item described by a unique slug, name, description, base price, images, publication state, sales count, average rating, category, and creation/update times.
- **Product Variant**: A purchasable product option identified by a catalog-unique SKU, with its own price, available stock, dynamic attributes, and optional image.
- **Category**: The shared classification associated with a product. Category identity, hierarchy, live slug, aliases, cache, and CRUD remain owned by module 004; Products validates category references only. A temporary minimum persisted fallback is permitted only for isolated Product implementation.
- **Order Reference**: The order-item snapshot is the source of truth for purchase history. A transactional product reference count is a concurrency guard; any order writer must update it with the snapshot in the same transaction. Order and checkout APIs remain out of scope.

## Constitution Alignment *(mandatory)*

- **Architecture**: Product discovery and administration remain a focused catalog capability, with clear boundaries from category, cart, and order responsibilities.
- **Persistence**: Product variants remain part of their product; category associations and order history must remain valid, and removing ordered products must preserve historical records.
- **Security**: Catalog browsing is public, while product changes are restricted to authenticated administrators.
- **Redis**: Product details may be cached for up to ten minutes; cached responses must meet the specified responsiveness target, and all product changes must make affected details current immediately.
- **API Contract**: Product interactions must remain compatible with existing clients and provide consistent, documented success and error outcomes.
- **Testing**: Tests cover public visibility, search and filtering, pagination, variant and uniqueness validation, administrator access, cache freshness, and order-safe removal.
- **Operations**: Cached-detail responsiveness and successful catalog journeys are measurable; failures must be visible to operators and users.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With no concurrent benchmark traffic, in 1,000 sequential product-detail service calls after warming the Redis detail cache, at least 950 calls complete in under 5 milliseconds. Measure from immediately before the Redis lookup through cached-payload decoding; exclude authorization, HTTP serialization, client/network latency, and database misses, and record the runtime and benchmark environment.
- **SC-002**: Every valid catalog query returns the correct filtered and sorted results with pagination metadata that matches the complete result set.
- **SC-003**: At least 95% of representative customer test sessions can locate a matching published product using catalog search or filters.
- **SC-004**: 100% of unauthorized product mutations are rejected without changing product data.
- **SC-005**: 100% of products referenced by an order remain available to preserve order history after an administrator removes them; products without order references are removed.
- **SC-006**: After a successful product change or removal, the next detail request for each affected slug returns current data or not found, with no stale cached result.

## Assumptions

- Price filtering matches a product when its base price or at least one variant price falls within the supplied inclusive bounds; when sorting by price, base price is used.
- Search is case-insensitive and ignores leading and trailing whitespace.
- If no sort field is supplied, products are sorted by creation time descending; price sorts ascending; sold count and average rating sort descending. Equal values are ordered by product ID for stable pagination.
- Administrator access to unpublished products applies to both catalog listing and detail inspection; regular customer and guest access remains limited to published products.
- Products with no variants are valid; optional variant images and dynamic attributes may be omitted where otherwise valid.
- The working scope uses shared Category ownership from module 004 and reads Orders-owned snapshots for product-safe removal; Orders owns order/snapshot persistence and lifecycle. Isolated implementation may use a temporary Category fallback only for existence validation. Products does not add category-management or checkout/order APIs.
- Category integration is aligned with `specs/004-category-management/`: Products uses the shared Category identity and live slug contract rather than duplicating a separate category hierarchy. Category rename aliases and hierarchy behavior remain owned by the Category module; Products may only validate category existence and association. If the Category module is unavailable during isolated Product planning/implementation, the minimum persisted fallback Category shape may be used only until module 004 is integrated, and must not introduce a second slug or hierarchy authority.
- A product is retained if an order snapshot references it or its transactional reference count is positive. Snapshot presence is authoritative; a mismatch is handled conservatively by retaining the product and logging the inconsistency. Future order writers must update the reference count with the snapshot in the same transaction.
- No active inventory reservations exist in the current feature scope. Before checkout is enabled, the inventory integration must atomically reject SKU/stock updates for variants with active reservations using HTTP 409 Conflict; Products must not access stock-lock keys directly.
- `soldCount` is gross committed sales: increase it when online payment is verified or COD is confirmed, and do not decrement it on cancellation; cancellation restores physical stock only.
- The source document's “251 Created” is interpreted as a successful product-creation confirmation.
- Removal SHALL return HTTP 200 with `{ "outcome": "deleted" | "hidden", "id": "<product-id>" }`; delete and hide semantics SHALL be explicitly documented in the OpenAPI contract.
- No migration or product implementation is implied by this specification; it defines the intended behavior for the products feature.
