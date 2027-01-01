---
title: Fix a failed deployment
description: What to do when a deployment is rejected, pending or unauthorized.
---

Find the symptom. A release that fails validation never replaces the one that is
running.

## Rejected

| Code                   | What to change                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| `BUNDLE_REJECTED`      | The file cannot start. Build one ESM file with no unresolved imports and a default export. |
| `HEALTH_CHECK_FAILED`  | Make `/_platform/health` answer 2xx directly. A redirect fails.                            |
| `HEALTH_CHECK_TIMEOUT` | Answer the health check within 5 seconds, without network calls.                           |
| `PAYLOAD_TOO_LARGE`    | Shrink the bundle below 1,000,000 bytes: minify, drop dependencies, compress assets.       |
| `INVALID_BUNDLE`       | The file is empty. Check your build.                                                       |

## Published, awaiting confirmation

The release is saved, but the Gateway has not confirmed it, so `ruli` exits with
an error. The server retries at startup. To finish it now:

```sh
ruli app reconcile demo
```

Until it is finished, new deployments of this app answer `PUBLICATION_PENDING`.

## Conflict

`PUBLICATION_CONFLICT` means another deployment of the app was published while
yours was being prepared. Check `ruli app status demo` and deploy again.

## Unauthorized

- In CI: check that `REGULIK_URL` is your platform address, not the app address,
  and that the token was not rotated.
- On your computer: run `ruli auth login`.

## The app answers 503

The route or release is broken on the server. Check the
[Gateway codes](/reference/errors/#gateway) and the
[runtime logs](/how-to/operate-the-server/#read-logs). `ruli app reconcile demo`
publishes the saved release again.

## Every code

See [error codes](/reference/errors/).
