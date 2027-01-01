---
title: Run your own Regulik server
description: Install self-hosted Regulik on a clean VM and sign in from your computer.
sidebar:
  label: 1. Run your own server
---

In this tutorial you turn an empty virtual machine into a Regulik server with
HTTPS, then connect to it from your computer. Allow extra time for the first
installation: it builds the server image on the VM.

## Before you start

You need:

- A VM with **Ubuntu 24.04, Ubuntu 26.04 or Debian 13**, systemd and cgroups v2,
  on ARM64 or AMD64. Use a clean VM: the installer refuses to take over an
  existing setup.
- A public IPv4 address with TCP ports **80** and **443** open and free.
- A domain whose DNS records you can edit.
- Root access to the VM.

The examples use `example.com` and the address `203.0.113.10`. Replace both, or
let the [setup planner](/learn/setup/) do it.

## 1. Point DNS at the VM

Create two `A` records at your DNS provider:

```text
deploy.example.com    A    203.0.113.10
*.apps.example.com    A    203.0.113.10
```

The first is the address of the platform. The second covers every app, such as
`demo.apps.example.com`. Regulik never changes your DNS zone and needs no
provider token or wildcard certificate.

Wait until `dig +short deploy.example.com` prints your address. The installer
needs it to get a certificate.

## 2. Install ruli on the VM

Connect over SSH, become root and install the CLI:

```sh
sudo -i
curl -fsSL https://github.com/Regulik/regulik/releases/latest/download/install.sh | sh
export PATH="$HOME/.local/bin:$PATH"
ruli version
```

## 3. Install the server

```sh
ruli server install
```

Answer four questions:

| Question                           | Example              |
| ---------------------------------- | -------------------- |
| Deploy hostname                    | `deploy.example.com` |
| Applications domain (without `*.`) | `apps.example.com`   |
| Administrator email                | `you@example.com`    |
| Administrator password             | 8–128 characters     |

The installer adds rootless Podman and Caddy, builds the server image, starts
three services and waits until HTTPS answers. If the VM uses UFW, it also allows
ports 80 and 443.

<!-- generated:output:server-install -->

```text
  ● Regulik                                    Ready
    https://deploy.example.com

  ✓ Server installed

  Connect from your computer
    $ ruli host add my-regulik --url https://deploy.example.com
    $ ruli auth login
```

<!-- /generated -->

If a step fails, fix the cause and run the same command again. Saved answers are
reused.

## 4. Sign in from your computer

Install `ruli` on your own computer with the same `curl` command, then:

```sh
ruli host add my-regulik --url https://deploy.example.com
ruli auth login
```

Enter the administrator email and password. The first login prints your
addresses and a note about browser isolation.

```sh
ruli app list
```

An empty list means your server is ready.

## What you built

- `https://deploy.example.com` accepts your commands and deployments.
- Every app gets `https://<name>.apps.example.com`. Its certificate is issued on
  the first request, only for names you have published.

Next, [deploy your first app](/tutorials/first-app/). For logs, files and
services, see [operate the server](/how-to/operate-the-server/).
