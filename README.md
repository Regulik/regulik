<div align="center">

<h1>
  <a href="apps/docs/src/content/docs/index.mdx">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="apps/docs/src/assets/regulik-dark.svg">
      <img src="apps/docs/src/assets/regulik-light.svg" alt="Regulik" width="320">
    </picture>
  </a>
</h1>

<p><b>A cloud for small software. One user. A thousand apps.</b></p>

<p>
  <a href="https://github.com/Regulik/regulik/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Regulik/regulik/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="License: Apache 2.0" src="https://img.shields.io/badge/license-Apache%202.0-0B0B0F"></a>
</p>

<p>
  <a href="apps/docs/src/content/docs/tutorials/run-a-server.md">Get started</a> •
  <a href="apps/docs/src/content/docs/tutorials/first-app.md">First app</a> •
  <a href="apps/docs/src/content/docs/tutorials/build-with-an-agent.md">Build with an agent</a> •
  <a href="apps/docs/src/content/docs/reference/cli.md">CLI</a>
</p>

</div>

## What is Regulik?

Regulik is open-source infrastructure for small applications built by humans and
agents. Run it on your own VM and publish as many personal tools as you like:

- **One command to install.** `ruli server install` sets up a server with HTTPS.
- **One file per app.** A single ESM bundle with a `fetch` handler, no SDK and
  no containers.
- **An address per app.** `https://<name>.apps.example.com`, with no DNS changes
  when you add one.
- **Loaded on demand.** Apps share one `workerd` process; an idle app is a file
  on disk.
- **Push to deploy.** A GitHub Action and a deploy token scoped to one app.
- **Safe releases.** Each release is health checked before it replaces the old
  one.

> [!CAUTION]
> **Run only trusted apps.** Regulik does not enforce CPU or subrequest limits
> yet. Read the
> [trust model](apps/docs/src/content/docs/explanation/trust-model.md).

## Quickstart

On a clean Ubuntu or Debian VM with two DNS records pointing to it
([details](apps/docs/src/content/docs/tutorials/run-a-server.md)), as root:

```sh
curl -fsSL https://github.com/Regulik/regulik/releases/latest/download/install.sh | sh
export PATH="$HOME/.local/bin:$PATH"
ruli server install
```

Install `ruli` on your computer the same way, connect and deploy:

```sh
ruli host add my-regulik --url https://deploy.example.com
ruli auth login
ruli deploy demo ./dist/worker.js --create
```

The smallest app:

```js
export default {
  fetch() {
    return new Response("OK");
  },
};
```

## Everyday commands

| Command                             | Action                                   |
| ----------------------------------- | ---------------------------------------- |
| `ruli deploy demo ./dist/worker.js` | Publish a new release                    |
| `ruli app list`                     | List applications and their addresses    |
| `ruli app status demo`              | Show the active release                  |
| `ruli app token create demo`        | Issue a deploy token for CI              |
| `ruli app token rotate demo`        | Replace the token and revoke the old one |
| `ruli app reconcile demo`           | Finish a pending deployment              |

## Documentation

The documentation is itself a Regulik app. Its source is in
[apps/docs](apps/docs/src/content/docs).

| Topic        | Pages                                                                                                                                                                                                                                                |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tutorials    | [Run a server](apps/docs/src/content/docs/tutorials/run-a-server.md) · [First app](apps/docs/src/content/docs/tutorials/first-app.md) · [Build with an agent](apps/docs/src/content/docs/tutorials/build-with-an-agent.md)                           |
| How-to       | [Deploy from GitHub](apps/docs/src/content/docs/how-to/deploy-from-github.md) · [Tokens](apps/docs/src/content/docs/how-to/manage-tokens.md) · [Operate the server](apps/docs/src/content/docs/how-to/operate-the-server.md)                         |
| Reference    | [App contract](apps/docs/src/content/docs/reference/app-contract.mdx) · [CLI](apps/docs/src/content/docs/reference/cli.md) · [HTTP API](apps/docs/src/content/docs/reference/http-api.md) · [Errors](apps/docs/src/content/docs/reference/errors.md) |
| Explanation  | [How it works](apps/docs/src/content/docs/explanation/how-it-works.md) · [Deployments](apps/docs/src/content/docs/explanation/deployments.md) · [Trust model](apps/docs/src/content/docs/explanation/trust-model.md)                                 |
| Contributing | [Run from source](apps/docs/src/content/docs/how-to/run-from-source.md)                                                                                                                                                                              |

## Get help

Report bugs and ask questions in
[GitHub Issues](https://github.com/Regulik/regulik/issues).

## License

[Apache 2.0](LICENSE)
