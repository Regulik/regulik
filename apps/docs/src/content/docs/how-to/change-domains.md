---
title: Change domains
description: Move the platform address or the applications domain.
---

```sh
ruli domain origin                      # show the addresses
ruli domain origin admin.example.com    # change the platform address
ruli domain apps example-apps.net       # change the domain for new apps
```

`ruli domain` changes what the Control plane stores. It does **not** create DNS
records, certificates or reverse proxy rules.

## Platform address

Changing it signs out every operator at once. First make sure DNS and your
reverse proxy serve the new name, then add a profile and sign in:

```sh
ruli host add new-origin --url https://admin.example.com
ruli host use new-origin
ruli auth login
```

The address must not overlap the applications domain.

:::caution[Installed with `ruli server install`?] The installer wrote the Caddy
configuration for the names you gave it and offers no command to change them
yet. Changing a domain also means updating your reverse proxy by hand. :::

## Applications domain

Only apps registered afterwards use the new domain. Existing apps keep their
addresses.

For stronger browser isolation between the admin panel and apps from different
authors, use a separate registered domain for apps.
