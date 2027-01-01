---
title: Trust model
description: What Regulik isolates today and what it does not.
---

**Run only apps you trust.** Regulik is meant for your own software and for
people you would give an account on your server.

## What is in place

- Apps have no outbound network, no bindings, no filesystem and no access to
  platform credentials.
- A deploy token works for one application only.
- Platform and proxy headers are removed before an app sees a request.
- Services run rootless, apart from a restricted Caddy service.

## What is not

- The experimental Worker Loader enforces neither the 50 ms CPU limit nor the 50
  subrequest limit.
- A health check timeout cannot stop a synchronous infinite loop.
- All apps share one `workerd` process, so one app can slow or stall the rest.
- `workerd` alone is not a hardened sandbox for hostile code.

## Browser isolation

By default the admin panel and apps share a registered domain. If apps come from
different authors, give apps their own registered domain. See
[change domains](/how-to/change-domains/).
