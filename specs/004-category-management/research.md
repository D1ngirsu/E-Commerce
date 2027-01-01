# Phase 0 Research: Category Management

## Decision: Prisma/MongoDB self-relation model

**Decision**: Represent categories with `id`, `name`, `slug`, optional `parentId`, `createdAt`, and an updated timestamp if supported by project conventions. Prisma relations enforce parent/child and product association paths where modeled.

**Rationale**: It matches the supplied requirements and MongoDB/Prisma self-reference approach while keeping category identity independent from product records.

**Alternatives considered**:
- Embedded category tree: simpler reads but harder to maintain referential integrity and independent category mutations.
- Materialized-path/adjacency-list hybrid: better for deep hierarchy reads but not required for initial scope and adds migration complexity.

## Decision: Cache key and TTL

**Decision**: Cache the category tree under `categories:tree` with an explicit maximum TTL of 60 seconds, and invalidate or refresh it immediately after successful create/update/delete operations.

**Rationale**: Mutation invalidation provides immediate correctness in the normal path; the 60-second TTL prevents stale fallback data from exceeding the public-consistency target.

**Alternatives considered**:
- No cache: simpler consistency but conflicts with stated Redis performance requirements.
- Cache-aside only without mutation invalidation: stale public navigation can persist beyond the 60-second target.

## Decision: Concurrent conflict handling

**Decision**: Reject mutations whose prerequisite state has changed; update/delete operations use `If-Match: "<updatedAt>"`, and persistence checks cover slug uniqueness, parent existence, descendant/cycle checks, delete blockers, and concurrent writes. Stale or missing tokens return HTTP 409.

**Rationale**: The clarification requires conflicted mutations to be rejected rather than retried or overwritten, reducing ambiguity and preserving integrity.

**Alternatives considered**:
- Automatic retry: not selected because the user chose rejection.
- Last-write-wins: would permit hierarchy or delete integrity violations.

## Decision: Slug rename and redirects

**Decision**: Rename slug when name changes, reject slug conflicts, and retain or index old slugs long enough to redirect requests to the current slug.

**Rationale**: Redirect behavior cannot be implemented safely by changing only the live slug if old-slug lookup is absent.

**Alternatives considered**:
- Return not found for old slug: conflicts with clarification.
- Permanent alias records: possible, but old-slug history must be modeled and conflicts/race checks addressed.

## Decision: Automatic sibling order

**Decision**: Return siblings by creation time ascending, with category ID as a deterministic tie-breaker if timestamps are equal.

**Rationale**: It implements automatic creation order deterministically.

**Alternatives considered**:
- Alphabetical order: not selected.
- Explicit display order: not selected.
- Insertion order without tie-breaker: not deterministic.

## Remaining implementation questions

No functional clarification markers remain. Exact old-slug alias retention duration is an operational policy and should default to retain aliases until category deletion or reassignment, unless reassignment creates a conflict policy. This is not a blocking design unknown.
