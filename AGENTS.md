# Cloud for Small Software — Agent Instructions

## Code and API contracts

- Separate logical blocks with blank lines in application code and tests.
- Validate external input at system boundaries. Check real URL and filesystem limits.
- Model expected failures as typed results. Map them to HTTP responses at the boundary.

## Testing

- Test one observable scenario per test. Label Arrange, Act, and Assert explicitly.
  Keep tests independent of execution order.
- Use test-scoped Vitest fixtures for shared setup and `await using` for cleanup.
- Prefer real implementations, temporary files, and real workerd integration tests.
  Use typed fakes only where necessary. Avoid deep mocks, real timers in unit tests,
  and sleeps for synchronization.
- Run `deno task lint` and `deno task test`. Keep resource measurements separate
  with `deno task test:resources`.

## Git

Commit message must follow Conventional Commits syntax:
`<type>(<optional-scope>): <description>`. The subject and body must be written in English. Use
a type that reflects the change, such as `feat`, `fix`, `refactor`, `test`, `docs`, `build`, `ci`,
or `chore`; add a breaking-change marker or footer when applicable.
