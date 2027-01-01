# Feature Specification: Category Management

**Feature Branch**: `[004-category-management]`

**Created**: 2026-12-19

**Status**: Draft

**Input**: User description: "C:\Users\Admin\Desktop\E-Commerce NESTJS DOC\categories_requirements.txt - create spec for the Categories module"

## Clarifications

### Session 2026-12-19

- Q: Category cache refresh behavior after mutations → A: Refresh within 60 seconds.
- Q: Slug conflict behavior → A: Reject the request.
- Q: Concurrent category mutation policy → A: Reject the conflicted mutation.
- Q: Category sibling ordering → A: Automatic creation order.
- Q: Previous slug behavior after rename → A: Return HTTP 308 Permanent Redirect with `Location: /api/v1/categories/{current-slug}`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Browse the Category Hierarchy (Priority: P1)

A guest or customer opens the store and needs to browse product categories arranged in multiple levels.

**Why this priority**: Public category navigation is the primary customer-facing capability and enables product discovery independently of administration.

**Independent Test**: Request the public category hierarchy and verify that root categories and nested descendants are returned in a usable tree.

**Acceptance Scenarios**:

1. **Given** root categories and multiple descendant levels exist, **When** a guest requests the category hierarchy, **Then** the guest receives an organized nested category tree.
2. **Given** a category tree was previously requested, **When** the guest requests it again, **Then** the guest receives the same usable category hierarchy.
3. **Given** no categories exist, **When** a guest requests the category hierarchy, **Then** the guest receives an empty category collection.

---

### User Story 2 - View Category Details (Priority: P1)

A guest or customer selects a category and needs its parent context and direct subcategories.

**Why this priority**: Category detail navigation helps customers understand and move through the catalog.

**Independent Test**: Request a known category by slug and an unknown slug, and verify the returned context or not-found result.

**Acceptance Scenarios**:

1. **Given** a valid unique category slug, **When** a guest requests it, **Then** the guest receives the category with its parent when present and its direct children.
2. **Given** an unknown slug, **When** a guest requests it, **Then** the system returns a clear not-found result.

---

### User Story 3 - Maintain Categories (Priority: P1)

An administrator creates, renames, moves, and deletes categories while preserving a valid hierarchy.

**Why this priority**: Accurate category administration is required to keep the catalog navigable and consistent.

**Independent Test**: As an administrator, create a child category, update it, attempt prohibited circular moves, and delete eligible and non-eligible categories.

**Acceptance Scenarios**:

1. **Given** an administrator supplies a unique name and an optional existing parent, **When** the administrator creates the category, **Then** the category is created and becomes visible in the hierarchy.
2. **Given** a duplicate category name or generated slug already exists, **When** the administrator attempts creation, **Then** the system rejects the duplicate and keeps the existing catalog unchanged.
3. **Given** an existing category, **When** an administrator changes its name or valid parent, **Then** the category is updated and a new slug is reflected if the name changed.
4. **Given** a category's slug changes, **When** a guest requests the previous slug, **Then** the guest is directed to the new category slug.
5. **Given** an administrator sets a category's parent to itself or one of its descendants, **When** the update is submitted, **Then** the system rejects the circular relationship.
6. **Given** a category has no children and no assigned products, **When** an administrator deletes it, **Then** the category is removed.
7. **Given** a category has children or assigned products, **When** an administrator deletes it, **Then** deletion is rejected and the category remains.

---

### Edge Cases

- A name cannot generate a valid or unique URL-friendly identifier.
- A requested parent category does not exist.
- A category update or delete races with another catalog change.
- A category update or delete that conflicts with another concurrent catalog change MUST be rejected.
- A category is moved beneath a descendant or itself.
- A delete is attempted while a child or assigned product is added concurrently.
- A public category request occurs while category data is being updated.
- A cached category tree differs temporarily from stored category data after an update.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST provide a public category hierarchy containing root categories and nested descendants.
- **FR-002**: The system MUST provide public detail for a category identified by its unique slug.
- **FR-003**: The system MUST include the category's parent, when present, and direct children in category detail.
- **FR-004**: The system MUST return a clear not-found result for an unknown category slug.
- **FR-005**: An administrator MUST be able to create a category with a name and optional parent.
- **FR-006**: The system MUST generate a URL-friendly slug from a category name.
- **FR-007**: The system MUST prevent duplicate category slugs and MUST reject create or update requests that would produce an already-used slug.
- **FR-008**: The system MUST verify that a supplied parent exists before creating or updating a category.
- **FR-009**: An administrator MUST be able to update a category name and parent.
- **FR-010**: The system MUST update the slug when a category name changes, while preventing slug conflicts.
- **FR-011**: The system MUST reject a parent assignment that is the category itself or any of its descendants.
- **FR-012**: The system MUST allow deletion only when the category has no direct children and no assigned products.
- **FR-013**: The system MUST refresh customer-facing category navigation after category create, update, or delete operations, with the change reflected within 60 seconds.
- **FR-014**: Category create, update, and delete operations MUST be restricted to authorized administrators.
- **FR-015**: Public category browse and detail operations MUST remain available to guests and customers.
- **FR-016**: Category operations MUST validate required inputs and reject malformed or unsupported values clearly.
- **FR-017**: The public category hierarchy and detail contract MUST be documented for consumers.
- **FR-018**: The system MUST not leave orphan category references as a result of supported category operations.
- **FR-019**: Concurrent conflicting category update and delete mutations MUST be detected using the category `updatedAt` value as an optimistic-concurrency token supplied by `If-Match: "<updatedAt>"`. Category creation has no existing category to target and SHALL not require If-Match; it SHALL still reject slug/parent conflicts with an actionable HTTP 409 response. If an update/delete token is missing or stale, the system MUST reject the mutation with HTTP 409 using the project Error schema and MUST not change the category or hierarchy.
- **FR-020**: The system MUST redirect requests for a category's previous slug to the category's current slug after a successful slug change using HTTP 308 Permanent Redirect and a `Location` header containing `/api/v1/categories/{current-slug}`. Every former alias SHALL resolve directly to the current live slug rather than through an alias chain.
- **FR-021**: Sibling categories MUST be presented in automatic creation order unless a later category-management capability explicitly changes ordering behavior.

### Key Entities *(include if feature involves data)*

- **Category**: A product classification with a name, unique URL-friendly slug, optional parent, direct children, assigned products, and creation time.
- **Category Hierarchy**: The nested collection of categories rooted at categories with no parent.
- **Product Association**: The relationship that assigns a product to a category and prevents deletion of categories still in use.

## Constitution Alignment *(mandatory)*

- **Architecture**: The feature remains within the Categories module of the modular monolith, with cross-cutting concerns reused from shared project boundaries.
- **Persistence**: Category parent/child relationships, assigned products, slug uniqueness, and hierarchy lookup integrity must be accounted for in the persistence design.
- **Security**: Public browse/detail access is separate from administrator-only create, update, and delete operations.
- **Redis**: The customer-facing category tree is cacheable and must be invalidated or refreshed after catalog changes.
- **API Contract**: Public category operations follow the project API, validation, response, error, and Swagger conventions.
- **Testing**: Tests must cover public browsing, slug detail, administration authorization, uniqueness, circular moves, delete constraints, cache freshness, and concurrent integrity.
- **Operations**: Cache availability, failure observability, and environment configuration must be identified and tested during planning.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In the normal-load benchmark defined in `quickstart.md`, at least 95% of public category tree requests complete successfully in under 2 seconds.
- **SC-002**: 100% of tested circular parent assignments and unknown-parent assignments are rejected.
- **SC-003**: 100% of tested categories with direct children or assigned products remain undeleted after deletion attempts.
- **SC-004**: 100% of tested duplicate slug creation attempts are rejected.
- **SC-005**: The 60-second cache-refresh target in FR-013 SHALL be measured from successful mutation completion to public hierarchy convergence.
- **SC-006**: At least 19 of 20 representative customer or guest test participants find a valid category and its direct subcategories on the first attempt within 2 minutes.
- **SC-007**: Unauthorized users cannot perform create, update, or delete operations in 100% of authorization tests.
- **SC-008**: Supported category operations produce no orphan category references in repeated integrity tests.

## Assumptions

- Existing authentication and role mechanisms identify authorized administrators.
- Category names that generate an already-used slug are rejected; no numeric or administrator-defined slug alternative is provided in this feature.
- Public guests and customers have read-only category access.
- The cached category tree is refreshed within one minute after a successful category mutation.
- Deletion SHALL return HTTP 200 with `{ "deleted": true, "id": "<category-id>" }` after the category is confirmed removed.
- Slug generation uses the project's established URL-friendly conventions.
- Categories at the same hierarchy level are presented in automatic creation order.
- Direct children and assigned products are the only category deletion blockers for this feature.
