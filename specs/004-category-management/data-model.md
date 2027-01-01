# Data Model: Category Management

## Category

| Field | Meaning | Validation/constraint |
|---|---|---|
| `id` | Stable category identifier | Required, unique |
| `name` | Administrator-facing category name | Required, non-empty |
| `slug` | URL-friendly unique identifier | Required, unique |
| `parentId` | Parent category identifier | Optional; must reference an existing category |
| `createdAt` | Creation timestamp | Required; immutable on normal updates |
| `updatedAt` | Latest update timestamp | Updated on mutation |

Relationships:
- A category may have no parent or exactly one parent.
- A category may have multiple direct children.
- Categories may be associated with products; delete is prohibited while associations exist.

## CategorySlugAlias

| Field | Meaning | Validation/constraint |
|---|---|---|
| `slug` | Previous category slug | Unique; points to exactly one category |
| `categoryId` | Current category identifier | Required, existing category |

The alias exists to support redirecting old slugs after rename. An alias MUST not collide with the live slug namespace or an alias of another category.

## Integrity rules

- Live slugs are unique.
- A slug alias cannot become a live slug or alias used by another category.
- `parentId` cannot equal the category ID.
- `parentId` cannot identify a descendant.
- Parent must exist.
- Deleting a category requires no direct children and no product associations.
- Conflicting concurrent mutations are rejected rather than overwritten.
- Siblings are ordered by ascending `createdAt`, then deterministic category ID.

## State transitions

Categories have no lifecycle/status state. Supported mutations are create, update, and delete.

- Create: validate name/slug/parent; persist; invalidate/refresh tree.
- Update: validate existence, slug, parent/cycle, and concurrency; persist; create/retire slug aliases according to rename; invalidate/refresh tree.
- Delete: validate existence/concurrency, children, and product associations; persist deletion; invalidate/refresh tree.
