# Cloud for Small Software — Agent Instructions

## Setup

To setup node use `nvm use v26`.

## Code and API contracts

- Define Control and internal Gateway HTTP contracts with hono-openapi in
  `packages/api`. Use `validator` and `resolver` with Valibot schemas on Hono routes.
  Run `deno task api:generate` and commit the OpenAPI and TypeScript outputs together.
  Verify them with `deno task api:check` and contract tests.
- Separate logical blocks with blank lines in application code and tests.
- Validate external input at system boundaries. Check real URL and filesystem limits.
- Model expected failures as typed results. At the HTTP boundary, use the app's
  `errorResponse(kind)` helper to derive the JSON body and HTTP status from
  the error contract and set `Cache-Control: no-store`.

## Application structure

- Organize `apps/<app>/src` into vertical slices by bounded context. Use `domain/`
  for rules, `service/` for use cases and ports, and `infra/` for adapters as needed.
- Wire adapters at the app root. Access other slices only through their services.
- Keep app-local shared code in `shared/` and cross-app contracts in `packages/contracts/`.

## Classes and dependencies

- Write repositories, services and stateful adapters as classes that implement
  their ports and keep dependencies in `#private` fields. Keep use cases, domain
  rules and route registration as functions.
- Inject objects, not bags of closures. Narrow them with an interface or `Pick`,
  and never pass a method detached from its object.

## Types and input validation

- Brand domain primitives (IDs, hostnames, tokens, revisions). Create them by
  parsing with a schema, not with `as`, and keep the brand across layers.
- Parse in the route validator so handlers receive domain types. The validator
  schema also shapes the live OpenAPI, so run `deno task api:check`.
- Parse stored rows in the repository: Drizzle `$type` checks nothing. Tightening
  a shared rule then needs a migration or a separate read schema.
- Bound request bodies and any cache keyed by untrusted input.
- Parse secrets with `v.safeParse`: `v.parse` errors retain the rejected value.
- Map public responses field by field; do not spread internal records.

## Functional Core, Imperative Shell

- Give each business use case its own function with explicit inputs and results.
  Extract shared logic. Avoid generic dispatchers and flags that select a use case.
- Keep business decisions in pure functions within the feature that owns them.
  Pass current state and inputs as values. Return typed decisions, expected
  failures or the next state without mutating inputs.
- Keep HTTP, SQLite, files, environment access, prompts, clocks and randomness
  in the imperative shell. Read inputs there, call the core, apply the decision,
  and translate the result into an HTTP response or CLI output.
- Keep related reads and writes in the same transaction when a decision depends
  on persisted state. Pass data to the core without exposing database handles.
- Test decisions directly without mocks. Exercise the shell with integration
  tests. Prefer small feature-specific functions over generic frameworks.

## Idempotency and optimistic locking

- Deduplicate retries by unique constraints or stable operation IDs. Never replay secrets.
- Check the original version atomically with the write. Surface conflicts to the caller.
- Lock file updates across processes from read through atomic replacement.
  Release locks before external calls and recheck state afterward.
- Document and test retries, conflicts, lost responses and recovery across stores.

## Testing

- Test one observable scenario per test. Label Arrange, Act, and Assert explicitly.
  Keep tests independent of execution order.
- Do not use `if` statements in tests. Split scenarios with different behavior
  or assertions into separate test cases.
- Use test-scoped Vitest fixtures for shared setup and `await using` for cleanup.
- Prefer real implementations, temporary files, and real workerd integration tests.
  Use typed fakes only where necessary. Avoid deep mocks, real timers in unit tests,
  and sleeps for synchronization.
- Run `deno task lint` and `deno task test`. Keep resource measurements separate
  with `deno task test:resources`.

## Documentation

- The site lives in `apps/docs` and follows Diátaxis: `tutorials/`, `how-to/`,
  `reference/`, `explanation/`. Put a fact in one page and link to it.
- A change in behavior visible to users updates the documentation in the same
  change. Write it in English, following the brand voice: direct and exact,
  without invented benchmarks.
- Never edit generated pages, `src/data` or `generated:` regions by hand. Run
  `deno task docs:generate`; CI runs `deno task docs:check`.
- Verify with `deno task docs:build` and `deno task docs:test`. Examples that
  readers copy must be tested against the real code.
- The site is one app bundle and must stay within the bundle limit.
- Keep the README short: product features and a quickstart.

## Git

Commit message must follow Conventional Commits syntax:
`<type>(<optional-scope>): <description>`. The subject and body must be written in English. Use
a type that reflects the change, such as `feat`, `fix`, `refactor`, `test`, `docs`, `build`, `ci`,
or `chore`; add a breaking-change marker or footer when applicable.
