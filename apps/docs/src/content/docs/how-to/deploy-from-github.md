---
title: Deploy from GitHub Actions
description: Add the Regulik deploy action to an existing repository.
---

The action installs `ruli`, publishes `dist/worker.js` and waits until the
release is confirmed.

## 1. Issue a token

```sh
ruli app token create demo --create
```

Save the token now. It is shown only once.

## 2. Configure the repository

Under **Settings → Secrets and variables → Actions** add:

- variable `REGULIK_URL`: your platform address, such as
  `https://deploy.example.com`;
- secret `REGULIK_DEPLOY_TOKEN`: the token.

## 3. Add the workflow

Save as `.github/workflows/deploy.yml`. Your build must write the bundle to
`dist/worker.js` in the repository root.

```yaml title="deploy.yml"
name: Deploy to Regulik
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
concurrency:
  group: regulik-production
  cancel-in-progress: false
jobs:
  deploy:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false
      - uses: actions/setup-node@v4
        with:
          node-version: 26
      - run: npm ci
      - run: npm test
      - run: npm run build
      - uses: Regulik/regulik/deploy@main
        with:
          url: ${{ vars.REGULIK_URL }}
          token: ${{ secrets.REGULIK_DEPLOY_TOKEN }}
```

Keep the `setup-node` step: the action needs Node.js 26. A `concurrency` group
stops two pushes from publishing at the same time.

See the [action reference](/reference/deploy-action/).

## Other CI systems

Any runner with `ruli` installed can deploy with the same two values:

```sh
export REGULIK_URL=https://deploy.example.com
export REGULIK_DEPLOY_TOKEN=... # from your CI secret store
ruli deploy ./dist/worker.js
```

A non-zero exit code means the release is not confirmed.
