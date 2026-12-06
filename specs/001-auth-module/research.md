# Phase 0 Research

## Decision: Local credential security

- **Decision**: Hash passwords with bcrypt, use a project-configured cost factor, and never persist or return plaintext passwords.
- **Rationale**: bcrypt is already a project dependency and matches the secure local credential requirement.
- **Alternatives considered**: Plaintext storage rejected; Argon2 would add a dependency without a documented project need.

## Decision: Refresh-token rotation

- **Decision**: Store each refresh session as `refresh_token:<userId>:<tokenId>` in Redis with a 7-day TTL and maintain `refresh_sessions:<userId>` as a Redis set containing active token IDs with the same bounded lifetime. Delete the old key and set member, then atomically create the replacement key and set member only after valid checks. When reuse is detected, use a Lua script to remove all active session keys indexed by the account set.
- **Rationale**: Per-session keys support device logout; the account set supports deterministic replay revocation of all sessions without unsafe key scanning.
- **Alternatives considered**: Single refresh token per user would prevent reuse detection and logout isolation.

## Decision: Replay revocation

- **Decision**: An already-consumed refresh token with no valid current key triggers revocation of all refresh keys for the user and creation of no replacement session.
- **Rationale**: This contains a stolen rotated credential while avoiding a separate replay ledger after the affected session is otherwise expired.
- **Alternatives considered**: Rejecting only the reused credential would leave other compromised sessions active.

## Decision: Access-token logout blacklist

- **Decision**: Add `blacklist:<jti>` to Redis for the remaining access-token lifetime and check it in the JWT guard.
- **Rationale**: This immediately invalidates the current access credential without changing all sessions.
- **Alternatives considered**: Removing only refresh state would allow the access token to remain usable until expiry.

## Decision: OAuth2 credential delivery

- **Decision**: Return no access or refresh credential in OAuth redirect query parameters. Keep the access credential in frontend memory and set an HttpOnly, Secure, host-only refresh cookie with `SameSite=None`, `Path=/api/v1/auth`, and no explicit `Domain`. Configure credentialed CORS for the validated frontend origin.
- **Rationale**: The refresh cookie reduces script access; the access credential remains usable for API authorization and is naturally short-lived.
- **Alternatives considered**: Both in redirect query parameters were rejected due to URL leakage; both in cookies would expose the access credential to unnecessary browser cookie storage.

## Decision: OAuth2 account linking

- **Decision**: Link only a verified provider email to an existing local account with the same normalized email. A provider identity that differs but an email does not match remains a separate identity only after provider verification.
- **Rationale**: Verified email matching prevents unverified identities from taking over an account.
- **Alternatives considered**: Always linking by email was rejected due to account-takeover risk; always creating duplicates would break uniqueness.

## Decision: GitHub OAuth2 support

- **Decision**: Add the Passport GitHub OAuth2 strategy dependency and configure separate GitHub environment variables.
- **Rationale**: The project already uses Passport strategies and GitHub is an explicit functional requirement.
- **Alternatives considered**: Generic OAuth2 strategy is less type-safe and duplicates provider-specific profile mapping.

## Decision: Identity separation

- **Decision**: Store provider and providerId together and enforce uniqueness for provider/providerId pairs, while preserving case-insensitive email uniqueness.
- **Rationale**: This supports provider separation and prevents duplicate provider identities.
- **Alternatives considered**: Using email alone across providers would collapse different external identities.
