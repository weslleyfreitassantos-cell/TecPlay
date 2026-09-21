# Security Policy

Show is an actively developed digital-signage platform. Security issues can affect Studio users, device credentials, media integrity, proof-of-play data and streaming egress.

## Reporting

Do not publish real device secrets, Supabase service-role keys, production tokens, tenant data or exploitable private endpoints in a public issue.

For private disclosure, contact the repository owner through the contact information on the GitHub profile. Include the affected component, reproduction steps, impact and a sanitized proof of concept when possible.

## Security boundaries

### Studio

- browser clients use public Supabase client configuration;
- privileged service-role credentials must never be bundled into Vite output;
- tenant/user access should remain constrained by RLS and explicit RPC authorization.

### Android Player

- the APK must not contain service-role credentials;
- each device uses its own device credential;
- static content is staged and validated before replacing the active revision;
- local last-known-good state is preserved when a new revision cannot be verified.

### Stream Gateway

- upstream URLs are untrusted input;
- private, loopback, link-local and other internal-network destinations must remain blocked;
- redirects and DNS resolution must not become an SSRF bypass;
- only explicitly trusted Show origins should receive privileged treatment.

### Proof-of-play and telemetry

Playback and diagnostic records can contain operationally sensitive information. Production deployments need explicit retention, access-control and deletion policies.

## Before production use

Complete and document:

- device credential rotation/revocation;
- Supabase/RLS authorization review;
- stream-gateway SSRF/redirect/DNS-rebinding review;
- rate limits for device and public endpoints;
- proof-of-play and telemetry retention;
- secure APK update/signing strategy;
- production secret management;
- backup/restore procedures;
- dependency/container scanning;
- incident response and audit procedures.

## Development values

Example endpoints, debug signing material and local/demo configuration are development-only. Do not reuse them as production credentials or production trust anchors.
