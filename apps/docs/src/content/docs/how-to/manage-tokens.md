---
title: Manage deploy tokens
description: Issue, rotate and recover per-app deploy tokens.
---

Each app has at most one deploy token. You need an operator session.

## Issue the first token

```sh
ruli app token create demo --create
```

`--create` registers the app if it does not exist. The command never replaces an
existing token.

## Rotate a token

```sh
ruli app token rotate demo
```

The old token stops working immediately. Update `REGULIK_DEPLOY_TOKEN` wherever
you use it.

## Lost response

A token is displayed once and cannot be read again. `TOKEN_ALREADY_CREATED` or
`TOKEN_ALREADY_ROTATED` means the operation finished but its secret is gone.
Check the token generation, then rotate:

```sh
ruli app status demo
ruli app token rotate demo
```

Do not put rotation into an automatic retry loop. `ruli` already retries the
same request once, safely.
