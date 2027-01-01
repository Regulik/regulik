---
title: Docs for agents
description: Machine-readable versions of this documentation.
---

## Index files

| URL                                  | Content                                |
| ------------------------------------ | -------------------------------------- |
| [`/llms.txt`](/llms.txt)             | Entry point that links the files below |
| [`/llms-full.txt`](/llms-full.txt)   | All pages in one file                  |
| [`/llms-small.txt`](/llms-small.txt) | The same without secondary details     |

## One page

Replace the trailing slash of a page URL with `.md`:

```text
/reference/app-contract/  →  /reference/app-contract.md
```

Or ask for Markdown with a header on the normal URL:

```sh
curl -H 'Accept: text/markdown' https://docs.apps.example.com/reference/cli/
```

People can use the **Copy Markdown** button on each page.

## Rules worth giving an agent

- An app is one ESM file of at most 1,000,000 bytes with a default `fetch`.
- `/_platform/health` answers 2xx.
- No outbound network, environment variables or persistent storage.
- Use `ruli --json` and check the exit code; `pending` is not success.
- Never print a deploy token or place it in a prompt or a repository.

The [build with an agent](/tutorials/build-with-an-agent/) tutorial has a
ready-made prompt.
