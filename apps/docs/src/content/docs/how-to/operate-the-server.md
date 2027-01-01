---
title: Operate the server
description: Services, logs, files, firewall and unattended installation.
---

These steps apply to a server installed with `ruli server install`. Run them as
root on the VM. File locations are listed in the
[server reference](/reference/server/).

## Check services

```sh
systemctl --user --machine=regulik@.host status regulik-control regulik-runtime
systemctl status regulik-caddy
curl -fsS https://deploy.example.com/health
```

## Read logs

```sh
journalctl -b --no-pager _SYSTEMD_USER_UNIT=regulik-control.service
journalctl -b --no-pager _SYSTEMD_USER_UNIT=regulik-runtime.service
journalctl -u regulik-caddy
```

## Install without prompts

Write the settings to a file. Keep the password in a second file that only root
can read.

```sh
install -m 600 /dev/null admin-password
read -rs password && printf '%s\n' "$password" > admin-password
cat > install.json <<'JSON'
{
  "deployHostname": "deploy.example.com",
  "applicationsDomain": "apps.example.com",
  "adminEmail": "you@example.com",
  "passwordFile": "admin-password"
}
JSON
ruli server install --non-interactive --config install.json
```

Remove `admin-password` after the installation succeeds.

## Firewall

With an active UFW, the installer allows TCP 80 and 443. It stops if you already
block or limit those ports. Use `--skip-firewall` to manage rules yourself, and
remember any firewall of your cloud provider.

## Retry or update

Running `ruli server install` again with the **same** `ruli` version repairs an
interrupted installation and keeps your data.

:::caution[No in-place upgrade yet] The installer refuses to run over a server
built by a different `ruli` version. Keep the version you installed with until
an upgrade path is released. :::

## Back up

Server state lives in `/var/lib/regulik` (database, bundles, routes) and
`/etc/regulik` (settings and the auth secret). A backup needs both. Restoring
them together is required: the installer refuses a partial installation.
