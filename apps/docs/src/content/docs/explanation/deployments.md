---
title: How deployments stay safe
description: Validation, atomic publication, confirmation, retries and conflicts.
---

A deployment goes through four steps.

1. **Store.** The bundle is saved under its hash and never changed.
2. **Validate.** The Gateway loads it in a temporary worker and calls
   `/_platform/health`. A failure stops here and the old release keeps serving.
3. **Publish.** The route file is replaced atomically.
4. **Confirm.** The Gateway checks that it serves exactly this revision.

Only a confirmed release is `applied`. If confirmation finds the published
release unhealthy, the deployment fails although the route already points to it:
deploy a working version. If the answer to step 4 is missing, the release is
`pending`: it may already serve traffic, but nobody has proved it. Control
retries at startup, and `ruli app reconcile` retries on demand.

The API answers `201` when a new release is applied, `200` if it had been
applied before and `202` while confirmation is missing. At startup Control
retries pending publications up to five times over half a minute if the Gateway
does not answer.

## Retries

Deploy, reconcile and token requests carry an `Idempotency-Key`. Repeating a
request with the same key cannot create a second release or token. Deploying
identical content again reports the release as already applied.

## Conflicts

If another release of the app is published while yours is being prepared, yours
is refused instead of overwriting it. Settings such as domains carry a revision
number, so a stale change is refused too.
