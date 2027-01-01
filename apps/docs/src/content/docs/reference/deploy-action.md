---
title: GitHub deploy action
description: Inputs and behavior of Regulik/regulik/deploy.
---

```yaml
- uses: Regulik/regulik/deploy@main
  with:
    url: ${{ vars.REGULIK_URL }}
    token: ${{ secrets.REGULIK_DEPLOY_TOKEN }}
```

There is no version tag for the action yet. `@main` follows the latest code; put
a full commit SHA there to pin it.

## Inputs

| Input   | Required | Meaning                                 |
| ------- | -------- | --------------------------------------- |
| `url`   | yes      | HTTPS origin of the Control API.        |
| `token` | yes      | Deploy token of the target application. |

## Requirements

- A runner with Bash and Node.js 26.
- A checked-out Git repository with the bundle at `dist/worker.js` in its root.

## Behavior

1. Installs the latest released `ruli` into a temporary directory.
2. Runs `ruli deploy --json` with the URL and token in the environment only.
3. If the server answers that the release is pending, polls its status for up to
   30 seconds.
4. Succeeds only when the release is `applied`.

The action has no outputs. It prints `Applied <releaseId> revision <n>`.
