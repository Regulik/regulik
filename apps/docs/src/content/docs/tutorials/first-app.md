---
title: Deploy your first app
description: Write a worker, deploy it with ruli and open it over HTTPS.
sidebar:
  label: 2. Deploy your first app
---

In this tutorial you write a small app, publish it to your server and change it
once. You need a server you are signed in to: see
[run your own server](/tutorials/run-a-server/).

## 1. Write the app

```sh
mkdir -p hello/dist
cd hello
```

Save this as `dist/worker.js`:

```js title="worker.js"
export default {
  fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/_platform/health") {
      return new Response("OK");
    }

    return new Response("Hello from " + url.hostname + "\n");
  },
};
```

That is a complete Regulik app: one file, a default export with `fetch`, and a
health endpoint. Regulik calls the health endpoint before it publishes a
release.

## 2. Deploy it

```sh
ruli deploy demo ./dist/worker.js --create
```

`--create` registers the application `demo`. Without it, `ruli` asks first.

<!-- generated:output:deploy -->

```text
  demo
    https://demo.apps.example.com

  ✓ Applied

  Deployment
    Revision       1
    Release        019b7a10-4c2e-7d31-9a55-1f0c8e2b6a47
```

<!-- /generated -->

**Applied** means the server runs exactly this release.

## 3. Open it

```sh
curl https://demo.apps.example.com/
```

```text
Hello from demo.apps.example.com
```

The first request can take a few seconds while the certificate is issued.

## 4. Change it

Edit the greeting in `dist/worker.js` and deploy again. You no longer need
`--create`.

```sh
ruli deploy demo ./dist/worker.js
```

The revision grows with every release:

```sh
ruli app status demo
```

<!-- generated:output:app-status -->

```text
  ● demo                                       Ready
    https://demo.apps.example.com

  Deployment
    Revision       1
    Release        019b7a10-4c2e-7d31-9a55-1f0c8e2b6a47

  Application
    ID             019b7a10-1111-7000-8000-000000000001
    Domain         ○ Pending
    Created        30 Dec 2026, 12:00 UTC
    Token gen.     1
```

<!-- /generated -->

If the new code cannot start or fails its health check, the deployment is
rejected and the previous release keeps serving.

## Next steps

- [Deploy from GitHub](/how-to/deploy-from-github/) on every push.
- Learn what an app may do in the [app contract](/reference/app-contract/).
