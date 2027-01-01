---
title: Server layout and configuration
description: Services, ports, files and Control environment variables.
---

## Services

| Unit              | Kind                               | Role                                     |
| ----------------- | ---------------------------------- | ---------------------------------------- |
| `regulik-control` | rootless Quadlet of user `regulik` | API, operator sessions, deployments      |
| `regulik-runtime` | rootless Quadlet of user `regulik` | `workerd`: routes requests and runs apps |
| `regulik-caddy`   | system service of user `caddy`     | HTTPS and certificates                   |

## Ports

| Address          | Service                      | Exposure                                 |
| ---------------- | ---------------------------- | ---------------------------------------- |
| `:80`, `:443`    | Caddy                        | public                                   |
| `127.0.0.1:3000` | Control API                  | through Caddy on the deploy hostname     |
| `127.0.0.1:8080` | Gateway, routes by `Host`    | through Caddy on the applications domain |
| `127.0.0.1:8081` | Gateway Internal API         | **never expose**                         |
| `127.0.0.1:9080` | certificate permission check | local                                    |

## Files of an installed server

| Path                                  | Content                                 |
| ------------------------------------- | --------------------------------------- |
| `/etc/regulik/installation.json`      | Installer answers, without the password |
| `/etc/regulik/Caddyfile`              | HTTPS configuration                     |
| `/etc/regulik/credentials/`           | Auth secret and initial settings        |
| `/var/lib/regulik/control/control.db` | SQLite database                         |
| `/var/lib/regulik/artifacts/`         | Immutable bundles                       |
| `/var/lib/regulik/routes/`            | Published route manifests               |

## Control without the installer

Control reads these environment variables:

| Variable                | Default                       |
| ----------------------- | ----------------------------- |
| `DATABASE_PATH`         | `/var/lib/regulik/control.db` |
| `ARTIFACTS_PATH`        | `/var/lib/regulik/artifacts`  |
| `ROUTES_PATH`           | `/var/lib/regulik/routes`     |
| `GATEWAY_URL`           | `http://127.0.0.1:8081`       |
| `CREDENTIALS_DIRECTORY` | `/run/credentials/regulik`    |
| `PORT`                  | `3000`                        |

The Gateway must read the same artifact and route directories.

Files in the credentials directory:

| File                            | Purpose                                                  |
| ------------------------------- | -------------------------------------------------------- |
| `auth-secret`                   | Required. Signs operator sessions.                       |
| `admin-email`, `admin-password` | First start only: create the operator, then remove them. |
| `control-origin`, `apps-domain` | Optional initial settings. Supply both or neither.       |

`control-origin` is a `host` or `host:port` without scheme. A stored setting
always wins over these files. Without them, the first successful login decides:
the origin comes from the request and the applications domain becomes
`apps.<origin-hostname>`. This needs a reverse proxy that checks the hostname,
overwrites forwarded headers and sends `X-Forwarded-Proto: https`.

With systemd, pass the files through `LoadCredential=`:

```ini
[Service]
User=regulik
StateDirectory=regulik
LoadCredential=auth-secret:/etc/regulik/auth-secret
LoadCredential=admin-email:/etc/regulik/admin-email
LoadCredential=admin-password:/etc/regulik/admin-password
```
