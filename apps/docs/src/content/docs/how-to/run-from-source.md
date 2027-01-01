---
title: Run from source
description: Run the Gateway locally, publish a bundle by hand and run the tests.
---

For working on Regulik itself. To use Regulik,
[run a server](/tutorials/run-a-server/).

## Start the Gateway

Use Node.js 26.15. From the repository root:

```sh
nvm install
npm ci
npm run build
mkdir -p .local/routes .local/artifacts/sha256
npm run gateway -- -d routes=.local/routes -d artifacts=.local/artifacts
```

It routes requests by `Host` on `127.0.0.1:8080` and serves its internal API on
`127.0.0.1:8081`.

## Publish a bundle by hand

Write the bundle first, then the manifest:

1. `.local/artifacts/sha256/<hash>.js`, where `<hash>` is the SHA-256 of the
   file.
2. `.local/routes/<hostname>.json`, a
   [route manifest](/reference/route-manifest/).

## Tests and API reference

```sh
deno task lint
deno task test
deno task test:resources   # latency, memory and CPU, macOS or Linux
deno task api:docs         # Swagger UI on http://127.0.0.1:8090
```

## Work on the documentation

```sh
deno task docs:install
deno task docs:dev
```

Facts that come from the code are generated. After changing commands, errors,
the API or limits, run `deno task docs:generate` and commit the result. Before a
pull request, run `deno task docs:check`, `deno task docs:build` and
`deno task docs:test`.

Images for shared links are drawn during the build. Edit their text, or choose
which pages use which, in `apps/docs/src/lib/social-cards.ts`.

The site is deployed as one Regulik app, so it has to fit into the bundle limit.
The build prints the size by file type and fails above the limit.
