# Regulik

Regulik routes HTTP requests by hostname and loads apps on demand in one
`workerd` process.

**Run only trusted apps.** The experimental Worker Loader enforces neither
the 50 ms CPU limit nor the 50-subrequest limit. Health check timeouts cannot
stop synchronous infinite loops.

## Run locally

Use Node.js 26.15.x. From the repository root, run

```sh
nvm install
npm ci
npm run build
mkdir -p .local/routes .local/artifacts/sha256
npm run gateway -- -d routes=.local/routes -d artifacts=.local/artifacts
```

The gateway reads from `/var/lib/regulik` by default. The commands above use
`.local/`. To publish an app, write the bundle first, then the manifest.

1. `artifacts/sha256/<hash>.js` — one ESM bundle, up to 1,000,000 bytes.
   Compute SHA-256 over the file's raw bytes.
2. `routes/<hostname>.json` — [route manifest](SPEC.md#63-route-manifest).
   The [schema](packages/contracts/route-manifest.ts) accepts hostnames up to
   250 bytes, compatibility dates from 2021-11-01 through 2026-12-16, and
   `compatibilityFlags: []`.

## Gateway

**Public** — `127.0.0.1:8080` routes by `Host`. Unknown hosts return 404.
Broken routes or releases return 503.

**Gateway Internal API** — `127.0.0.1:8081`. Restrict access to the control plane.
Do not expose this port through Caddy or any other public proxy.

| Endpoint | Purpose |
| --- | --- |
| `GET /_internal/health` | Check gateway health |
| `POST /_internal/validate` | Test a candidate in a temporary worker without publishing it |
| `POST /_internal/confirm` | Match the published manifest and test the active release |

Both POST endpoints accept a full manifest and return `applicationId`,
`releaseId`, and `revision`. The app must answer `/_platform/health` directly
with 2xx within five seconds. Redirects fail validation.

[Gateway errors](packages/contracts/gateway-error.ts) contain `code`, `message`,
and `statusCode`. The gateway preserves app responses.

## Tests

`npm test` builds the gateway and runs unit, component, and integration tests.
Coverage measures only code running in Node.js.

Run `npm run test:resources` separately on macOS or Linux to measure latency,
RSS, CPU time, and child processes with 0, 1, 10, and 100 apps.
See [deno.json](deno.json) for individual test commands.
