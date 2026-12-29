# Regulik

Regulik routes HTTP requests by hostname and loads apps on demand in one
`workerd` process.

**Run only trusted apps.** The experimental Worker Loader enforces neither
the 50 ms CPU limit nor the 50-subrequest limit. Health check timeouts cannot
stop synchronous infinite loops.

## Install the CLI client

Once a [GitHub release](https://github.com/Regulik/regulik/releases) is
published, install or update on macOS or glibc Linux (ARM64 or AMD64) with

```sh
curl -fsSL https://github.com/Regulik/regulik/releases/latest/download/install.sh | sh
```

## API reference

Run `npm ci` and `deno task api:docs` at the repository root. Open
[Swagger UI](http://127.0.0.1:8090) to browse Control or Gateway Internal
without starting either service.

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

## Application management

For the first start, also provide `admin-email` and
`admin-password` (8–128 characters). Remove both bootstrap files once the
operator has been created. Use a writable private directory for SQLite.

Create a dedicated system user and state directory on Debian or Ubuntu:

```sh
sudo useradd --system --home-dir /var/lib/regulik --shell /usr/sbin/nologin regulik
sudo install -d -o regulik -g regulik -m 700 /var/lib/regulik
```

For credentials with systemd, use a unit:

```ini
[Service]
User=regulik
Group=regulik
StateDirectory=regulik
LoadCredential=auth-secret:/etc/regulik/auth-secret
LoadCredential=admin-email:/etc/regulik/admin-email
LoadCredential=admin-password:/etc/regulik/admin-password
# Optional initial installation settings. Include both lines or omit both.
LoadCredential=control-origin:/etc/regulik/control-origin
LoadCredential=apps-domain:/etc/regulik/apps-domain
```

With this configuration:

- `StateDirectory=regulik` automatically creates `/var/lib/regulik` with the
  correct owner, so the `install` command above is unnecessary.
- `LoadCredential=...` automatically creates `/run/credentials/regulik` for
  `regulik.service`.
- Control runs as `regulik` without sudo.

`CREDENTIALS_DIRECTORY` defaults to `/run/credentials/regulik` and
`DATABASE_PATH` to `/var/lib/regulik/control.db`.
`ARTIFACTS_PATH`, where Control stores uploaded bundles, defaults to
`/var/lib/regulik/artifacts`. Bundles are read-only and never replaced.
`GATEWAY_URL`, the internal Gateway API that validates releases, defaults to
`http://127.0.0.1:8081`. The Gateway must read the same artifacts directory.
`ROUTES_PATH`, where Control publishes route manifests, defaults to
`/var/lib/regulik/routes`. The Gateway must read it too.

A deployment answers 201 once the Gateway confirms it, 200 if the release was
already applied, and 202 while confirmation is missing. At startup Control retries pending
publications, up to five times over half a minute while the Gateway does not
answer; `ruli app reconcile <name>` does it on demand.

Deploy and reconcile require a UUID v7 `Idempotency-Key`; reuse it only to retry
the same request. A deployment answers 409 if another one of the same
application was published while it was being prepared, or while the previous one
is still unconfirmed.
