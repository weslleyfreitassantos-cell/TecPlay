# Contributing to Show

Show spans a web Studio, Supabase backend, Android Player and HLS stream gateway. Changes should be tested at the boundary they affect and should preserve offline/recovery behavior.

## Repository areas

```text
apps/web/                 Studio
apps/android/             Android Player
contracts/manifest/       versioned player contract
services/stream-gateway/  HLS gateway
supabase/                 schema, RPCs and Edge Functions
docs/                     architecture and operational documentation
```

## Verification

### Studio

```bash
cd apps/web
npm install
npm run typecheck
npm run build
```

### Stream gateway

```bash
cd services/stream-gateway
npm install
npm run typecheck
npm test
npm run build
```

### Android

Use the repository Android workflow as the reference build path. It verifies the generated debug APK, its SHA-256 and signing certificate.

## Architectural expectations

Changes should preserve these properties unless the architecture documentation is deliberately revised:

- published revisions are immutable;
- an incomplete revision never replaces a working active revision;
- static assets are validated before promotion;
- last-known-good survives temporary network failures;
- live streams are not treated as offline assets;
- device credentials remain separate from Studio user sessions;
- privileged Supabase credentials do not enter browser/APK bundles;
- playback events can survive temporary offline periods;
- stream upstream validation must not regress into an SSRF primitive.

## Playback changes

For changes to Media3/player transitions, consider at minimum:

- image → image;
- image → MP4;
- MP4 → image;
- MP4 → MP4;
- MP4 replay when configured duration exceeds file duration;
- natural video completion without explicit duration;
- failed/corrupt media;
- offline startup with last-known-good;
- connectivity loss/recovery;
- live stream buffering, failure and recovery.

Document any hardware/codec assumption that is not covered by automated tests.

## Database / contract changes

Schema, RPC and manifest changes should remain backward-conscious. Include migrations and update the Android/web contract handling in the same change when required.

## Security-sensitive changes

Changes involving RLS, device registration, media deletion, gateway URL handling, redirects, DNS resolution, proof-of-play or credentials require negative-path tests or an explicit explanation of how abuse is prevented.

Do not commit real secrets or production tenant data.
