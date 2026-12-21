# EHR Integration Architecture

## Current scope

**December 10, 2026:** See [Epic_Database_Architecture_Review.md](Epic_Database_Architecture_Review.md) for the running local catalog inventory, migration/test verification and proposed patient/visit/identity relationships. The proposal is not implemented. All 436 local database assertions now pass; production parity and live end-to-end Epic acceptance remain unverified.

**Burst 2:** The authenticated import RPC verifies the server-signed Epic binding, locks authorization rows, and enforces connection/organization consistency at insertion. [Import contract and key rotation](Summary_Workspace.md#burst-2-transactional-import).

**November 23, 2026 update:** The metadata-only scope below is historical. SMART retrieval is implemented in `docs/epic-visits.md`; authenticated, connection-bound artifact imports and the summary workspace are documented in `docs/Summary_Workspace.md`. The first version is sandbox-only with an explicitly configured, administratively verified connection.

JayCare currently stores only the metadata needed to describe future EHR
integrations. The database foundation does **not** connect JayCare to an EHR,
perform a SMART launch, exchange OAuth credentials, make FHIR requests, or
import patient or encounter data.

The foundation deliberately separates two concepts:

- `ehr_app_registrations` describes JayCare's vendor-issued application
  identity for one vendor environment and client ID. A registration is platform
  metadata and is not owned by a clinic.
- `ehr_connections` describes one organization's intended use of a registered
  app at a specific FHIR base URL. Each clinic connection has its own display
  name, lifecycle, creation actor, and approval or disabling metadata.

One app registration may be shared by multiple organizations. An organization
may also have multiple connections. A FHIR base URL is unique only within the
combination of organization and app registration; it must not be treated as a
globally unique clinic identifier because some vendors use shared endpoints.

## Connection lifecycle

A connection is one of:

- `pending`: no approval or disabling metadata is present.
- `active`: approval actor and time are present, and disabling metadata is not.
- `disabled`: disabling actor and time are present. Prior approval metadata may
  be retained.

Only an `active` connection will eventually be eligible for a SMART launch.
That eligibility statement is a future authorization precondition, not an
implemented launch capability.

## Security boundary

Both tables use Row Level Security and deny browser writes. App registrations
have no direct browser policy or privilege. Authenticated organization members
receive read-only access to their own organization's connection metadata via
`private.is_organization_member(organization_id)`. Anonymous and unrelated
authenticated users cannot read either table, and customer organization-admin
status does not expose app registrations.

The approved data contract prohibits secrets, client secrets, private keys,
access tokens, refresh tokens, credential references, launch-session data, and
PHI in either table. These restrictions must also be enforced by every future
privileged writer because general-purpose text columns cannot classify their
contents. The FHIR base URL is nonblank metadata only. Future privileged server
code must canonicalize it, require HTTPS where appropriate, verify the endpoint
and tenant relationship, and avoid relying on a simplistic SQL URL regex.

## Future work

The following remain intentionally unimplemented:

- narrow internal-admin registration and connection lifecycle functions;
- SMART launch and callback handling, OAuth, and PKCE;
- secure credential storage, rotation, and revocation;
- access-token and refresh-token handling;
- FHIR requests and patient or encounter imports;
- provider-identity linking, launch sessions, and audit events.

Each future capability requires a separate security design and approval. In
particular, adding credential storage must not broaden these metadata tables or
introduce service-role access as a shortcut around authorization.
