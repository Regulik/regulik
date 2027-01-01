---
title: How Regulik works
description: Control, Gateway and one workerd process behind a reverse proxy.
---

```text
ruli / GitHub Action ──▶ Caddy ──▶ Control ──▶ artifacts + routes
                           │                        │
       visitors ──────────▶└──▶ Gateway (workerd) ◀─┘
                                  └─ loads an app on demand
```

**Control** is the only writer. It authenticates operators and deploy tokens,
stores bundles by their SHA-256 and publishes a small route file per hostname.

**Gateway** is a Worker inside `workerd`. For each request it reads the route
for the `Host`, loads the release with the Worker Loader and hands the request
over. It reads files and never calls Control, so published apps keep serving
while Control is stopped.

**Caddy** terminates HTTPS. It asks for a certificate only for hostnames that
have a published route.

## Why one process

An app that nobody uses should cost almost nothing. There is no process,
container or port per app: an idle app is a file on disk. Loaded code and memory
belong to one `workerd` process and can be dropped at any time.

Running a thousand apps is a design goal, not a measured claim. To measure your
own setup, run `npm run test:resources` in the repository; it reports latency,
memory, CPU time and child processes for 0, 1, 10 and 100 apps.
