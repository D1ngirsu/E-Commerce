# Feature Specification: Authentication Module

**Feature Branch**: `001-auth-module`

**Created**: 2026-11-28

**Status**: Draft

**Input**: User description: "Viết spec cho module Auth - đăng ký và đăng nhập bằng email/mật khẩu, OAuth2 Google/GitHub, quản lý refresh token và đăng xuất."

## Clarifications

### Session 2026-11-28

- Q: Which session credential transport should OAuth2 sign-in use for returning access and refresh sessions to the frontend? → A: The access token is kept by the frontend in memory; the refresh credential is stored in an HttpOnly, Secure cookie.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Register and sign in with email and password (Priority: P1)

As a customer, I can create an account using my email and password, then sign in securely so I can access my personal shopping features.

**Why this priority**: This is the primary account entry path and is required before most customer features can be used.

**Independent Test**: Register a new customer, sign out if needed, sign in with the new credentials, and verify access is granted only with valid credentials.

**Acceptance Scenarios**:

1. **Given** an email not used by another account and a valid password, **When** the customer registers, **Then** the system creates a customer account and does not expose the password.
2. **Given** an existing account with matching valid credentials, **When** the customer signs in, **Then** the system grants a short-lived access session and a refresh session.
3. **Given** an email already registered under a different capitalization or another account, **When** the customer registers, **Then** the system rejects the duplicate without creating a second account.
4. **Given** a locked account, **When** the account owner attempts to sign in, **Then** the system denies the sign-in and reports that the account is inactive.

---

### User Story 2 - Sign in with Google or GitHub (Priority: P2)

As a customer or administrator, I can authenticate through a supported external identity provider so I do not need to maintain a separate password.

**Why this priority**: External sign-in reduces signup friction and is a required supported authentication method.

**Independent Test**: Complete each supported provider flow and verify account creation, account linking, or access denial for inactive accounts.

**Acceptance Scenarios**:

1. **Given** a new provider identity with a verified email, **When** the customer completes provider authorization, **Then** the system creates a customer account linked to that provider.
2. **Given** an existing local account with the same verified email, **When** the customer completes provider authorization, **Then** the system links or associates the identity without creating a duplicate account.
3. **Given** an inactive account, **When** its owner attempts provider sign-in, **Then** the system blocks the session and presents an account-error result.
4. **Given** an account already created through an external provider, **When** the owner attempts email/password sign-in, **Then** the system explains that provider sign-in is required.

---

### User Story 3 - Maintain a session securely (Priority: P1)

As a signed-in user, I can refresh an expiring session without exposing an old session indefinitely, and reused session credentials trigger the expected security response.

**Why this priority**: Continuous access and refresh-token rotation protect both usability and account security.

**Independent Test**: Refresh once, reject or revoke replayed old refresh credentials, and confirm the latest session works.

**Acceptance Scenarios**:

1. **Given** a valid refresh credential for an active account, **When** the user requests session renewal, **Then** the system replaces the old credential with a new access and refresh pair.
2. **Given** an already-used refresh credential, **When** it is submitted again, **Then** the system revokes all refresh sessions for that account and requires a new sign-in.
3. **Given** an unknown, expired, or altered refresh credential, **When** the user requests renewal, **Then** the system rejects the renewal without issuing new credentials.

---

### User Story 4 - Sign out and revoke the current session (Priority: P1)

As a signed-in user, I can sign out so the current access and refresh credentials cannot continue to provide account access.

**Why this priority**: Users must be able to end active sessions and immediately reduce risk if a device is lost or shared.

**Independent Test**: Sign out, then verify the revoked access credential and refresh credential cannot continue or renew a session.

**Acceptance Scenarios**:

1. **Given** an authenticated active session, **When** the user signs out, **Then** the current refresh credential is removed and the current access credential is revoked.
2. **Given** a revoked access credential, **When** it is used for a protected request, **Then** the system denies the request.
3. **Given** a revoked refresh credential, **When** it is used to renew a session, **Then** the system rejects the renewal.

---

### User Story 5 - Enforce public, user, and administrator access (Priority: P2)

As a customer or administrator, I receive access only to the parts of the system allowed for my role.

**Why this priority**: Authentication must distinguish public flows, ordinary customer capabilities, and administrative capabilities.

**Independent Test**: Test anonymous, customer, and administrator sessions against public and role-restricted features.

**Acceptance Scenarios**:

1. **Given** an anonymous visitor, **When** the visitor uses registration or sign-in, **Then** the public flow is available.
2. **Given** an authenticated customer, **When** the customer attempts a customer-safe or public capability, **Then** access is granted according to the customer's role.
3. **Given** an authenticated customer, **When** the customer attempts an administrator-only capability, **Then** the system denies access.
4. **Given** an authenticated administrator, **When** the administrator uses an administrator-only capability, **Then** access is granted.

### Edge Cases

- Email differs only by capitalization, surrounding whitespace, or presentation: the system normalizes it consistently and treats it as the same account.
- Registration submits password or role fields that are not accepted: the system rejects unexpected or unauthorized fields.
- OAuth provider reports an email that is not verified: the system does not link or create an account based on that unverified identity.
- OAuth provider data is missing a required email or profile identifier: the system stops the flow and returns a clear provider-account error.
- The account is locked after an existing session is issued: existing active sessions must not remain usable for protected operations.
- A refresh credential is valid, but the corresponding session was removed during logout or security revocation: renewal is rejected.
- Multiple devices sign in to the same account: one device's sign-out does not revoke all other devices unless replay or a security revocation is detected.
- Provider authorization is cancelled or fails: no account or session is created.
- An access credential expires naturally: protected requests are denied until the user obtains a valid refreshed session.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST allow a customer to register with email, password, and full name.
- **FR-002**: The system MUST validate email format and reject an email already used by another account regardless of capitalization.
- **FR-003**: The system MUST store credentials only in a protected, one-way form and MUST never expose or log the original password.
- **FR-004**: New accounts MUST receive the customer role and local credential provider by default.
- **FR-005**: The system MUST allow customers to sign in only when the email exists, the password matches, and the account is active.
- **FR-006**: The system MUST reject password sign-in for accounts created through an external provider and identify the provider required for sign-in.
- **FR-007**: The system MUST reject sign-in for inactive accounts with a clear forbidden result.
- **FR-008**: The system MUST support authorization and sign-in with Google and GitHub.
- **FR-009**: The system MUST create a customer account for a verified external identity that has no existing account.
- **FR-010**: The system MUST associate a verified external identity with an existing local account using the same email without creating a duplicate account.
- **FR-011**: The system MUST prevent external sign-in for inactive accounts.
- **FR-012**: The system MUST reject provider authorization that is cancelled, fails, lacks a verified email, or lacks a provider identity.
- **FR-013**: The system MUST issue a 15-minute access session and a 7-day refresh session after successful local or external authentication. Successful authentication MUST create the Redis refresh-session key and account session index, return the access credential in the intended frontend channel, and set the refresh credential in an HttpOnly, Secure, host-only cookie.
- **FR-013a**: After OAuth2 authentication, the system MUST keep the access credential in frontend memory and MUST deliver the refresh credential only through an HttpOnly, Secure, host-only cookie using `SameSite=None`, `Path=/api/v1/auth`, and no explicit `Domain`; neither credential MUST be placed in the redirect URL query string.
- **FR-013b**: After an OAuth2 callback, the system MUST redirect the frontend to the configured frontend origin without credentials and let the frontend exchange the newly issued HttpOnly refresh cookie through the public refresh endpoint to obtain the access credential. The access credential MUST then be kept only in frontend memory.
- **FR-013c**: A deactivated account MUST become unable to use existing access credentials for protected requests and existing refresh credentials for renewal.
- **FR-014**: The system MUST rotate refresh credentials: renewal invalidates the previous refresh credential and creates a new pair of credentials.
- **FR-015**: The system MUST revoke all refresh sessions for an account when an invalidated refresh credential is reused.
- **FR-016**: The system MUST reject unknown, expired, altered, or already revoked refresh credentials.
- **FR-017**: The system MUST remove the current refresh credential during logout.
- **FR-018**: The system MUST revoke the current access credential during logout until that credential would otherwise expire.
- **FR-019**: The system MUST deny protected requests that use a revoked access credential.
- **FR-020**: The system MUST distinguish public flows, authenticated flows, customer flows, and administrator flows.
- **FR-021**: The system MUST reject registration or update fields that attempt to assign an unauthorized role or alter protected account attributes.
- **FR-022**: The system MUST document the authentication flows and their request/response shapes for users of the API interface.
- **FR-023**: The system MUST provide consistent, user-facing success and error messages without disclosing whether a specific email exists during account-discovery flows where that disclosure could aid abuse.

### Key Entities *(include if feature involves data)*

- **Account**: Represents a customer or administrator, including email, display name, role, activation status, provider, and provider identity.
- **Provider Identity**: Represents a Google or GitHub external identity independently linked to an account, including the provider, provider identifier, and verified email.
- **Credential**: Represents the means used to authenticate an account, including one-way protected local passwords or an external provider identity.
- **Session**: Represents an authenticated relationship for a specific device or sign-in event, including access and refresh lifecycle information.
- **Refresh Credential**: Represents a longer-lived session credential that can be rotated and revoked.
- **Revoked Access Identifier**: Represents an access credential that must remain unusable until its natural expiration.

## Constitution Alignment *(mandatory)*

- **Architecture**: Authentication behavior remains within the authentication module; shared guards and role decorators provide the authorization boundary.
- **Persistence**: Account and provider data remain in the project's documented persistent account model; account linking must avoid duplicate records.
- **Security**: Public registration and sign-in flows are explicitly separated from protected and administrator flows. Passwords and secrets are not exposed.
- **Redis**: Refresh credential tracking and revoked access identifiers use isolated session namespaces with bounded lifetimes.
- **API Contract**: Public endpoints use the versioned API convention and are represented in the API documentation.
- **Testing**: Unit, integration, and end-to-end coverage must include registration, password sign-in, provider linking, refresh rotation, replay revocation, logout, and role enforcement.
- **Operations**: Provider and signing configuration are supplied through validated environment settings, with Docker dependencies for persistent storage and session state.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: At least 95 percent of new customers can complete registration and initial sign-in on the first attempt.
- **SC-002**: At least 95 percent of users can complete either Google or GitHub provider sign-in on the first attempt.
- **SC-003**: A valid refresh succeeds within 10 seconds for at least 99 percent of normal renewal attempts.
- **SC-004**: Session-security checks return a deny or allow decision within 10 milliseconds in at least 95 percent of protected requests.
- **SC-005**: Reused refresh credentials trigger account-session revocation within the immediately following renewal attempt.
- **SC-006**: Revoked access credentials are denied in 100 percent of subsequent protected requests before natural expiration.
- **SC-007**: Unauthorized role attempts are denied in 100 percent of tested customer-to-administrator access cases.
- **SC-008**: API documentation presents every public and protected authentication flow and includes accurate request and response descriptions.

## Assumptions

- The product serves web or mobile clients that can complete redirects or receive secure session credentials.
- Existing users include both customer and administrator roles.
- Google and GitHub OAuth2 provider applications and verified callback destinations are available to the system.
- Password sign-in is the default local credential method.
- A local account may be associated with a provider identity only when the provider supplies a verified email match.
- Logout revokes the current device/session, not every device signed in to the account.
- Access sessions are short-lived and refresh sessions remain valid for up to 7 days.
- OAuth2 access credentials are kept by the frontend in memory, while refresh credentials are delivered only through HttpOnly, Secure cookies and are not included in redirect URLs.
