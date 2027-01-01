---
title: Build an app with an agent
description: Ask Dot, a Grok bot or another agent to create a GitHub repository that deploys to Regulik.
sidebar:
  label: 3. Build with an agent
---

In this tutorial an agent writes your app and creates its repository. The
repository deploys itself to Regulik on every push. Your part is two GitHub
settings.

You can use Dot, a Grok bot or any agent that can work with your GitHub account.

## Who does what

| Who                    | Does                                                                |
| ---------------------- | ------------------------------------------------------------------- |
| Operator of the server | Registers the app and issues its deploy token.                      |
| Agent                  | Creates the repository, the app, the tests and the deploy workflow. |
| You                    | Add `REGULIK_URL` and `REGULIK_DEPLOY_TOKEN` to the repository.     |

If you run the server yourself, you are also the operator.

## 1. Get an address and a token

For now an operator registers each app. The operator picks a name and runs:

```sh
ruli app token create demo --create
```

<!-- generated:output:token-create -->

```text
  ○ demo                                  Registered
    https://demo.apps.example.com

  ✓ Deploy token created
    Generation 1

  Save this token now. It will not be shown again.

    <your-86-character-deploy-token>
```

<!-- /generated -->

The operator sends you three things over a private channel:

- the platform address, such as `https://deploy.example.com`;
- the app address, such as `https://demo.apps.example.com`;
- the deploy token.

:::danger[Keep the token out of the chat] Do not paste the token into a
conversation with an agent. Put it straight into GitHub in step 4. A token can
deploy only to its own app. :::

## 2. Connect GitHub

Ask your agent to connect its GitHub plugin and follow the authorization it
offers. In Dot, for example:

```text title="Message to your agent"
Connect the GitHub plugin.
```

## 3. Ask for the app

Copy this prompt, then replace the two lines at the top with your idea.

```text title="Prompt"
Create a new private GitHub repository named "demo" with this app:

A page that tells me how many days are left until a date I pick.

The app runs on Regulik. Follow these rules exactly:

- Build one ESM file at dist/worker.js, at most 1,000,000 bytes, with all
  dependencies bundled in. Its default export has a fetch(request) method.
- GET /_platform/health answers 200 within 5 seconds, without redirects.
- The app cannot make outbound network requests.
- There are no environment variables, secrets, databases or files. Memory is
  lost at any time. Keep state in the browser or in the URL.
- HTML, CSS and images are embedded in the bundle. Load nothing from CDNs.
- package.json has "build" and "test" scripts.
- Tests cover the health endpoint and the main page.
- Do not add a deploy token anywhere in the code.

Add this file as .github/workflows/deploy.yml and push to the main branch:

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
      - run: npm install
      - run: npm test
      - run: npm run build
      - uses: Regulik/regulik/deploy@main
        with:
          url: ${{ vars.REGULIK_URL }}
          token: ${{ secrets.REGULIK_DEPLOY_TOKEN }}
```

## 4. Add the two settings

Open the new repository on GitHub, then **Settings → Secrets and variables →
Actions**:

| Tab       | Name                   | Value                        |
| --------- | ---------------------- | ---------------------------- |
| Variables | `REGULIK_URL`          | `https://deploy.example.com` |
| Secrets   | `REGULIK_DEPLOY_TOKEN` | the token from step 1        |

## 5. Deploy

The first run started before the settings existed, so it failed. Open **Actions
→ Deploy to Regulik → Run workflow**. A green run ends with a line like this:

```text
Applied 019b7a10-4c2e-7d31-9a55-1f0c8e2b6a47 revision 1
```

Open your app address. From now on, ask the agent for changes: every push to
`main` deploys them.

## If it fails

The log shows an [error code](/reference/errors/). Give the whole log to your
agent: it contains no token. See also
[fix a deployment](/how-to/fix-a-deployment/).
