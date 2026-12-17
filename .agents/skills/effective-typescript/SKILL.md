---
name: effective-typescript
description: Write, refactor, and review maintainable TypeScript using type-driven design, strict type checking, safe inference, discriminated unions, and explicit runtime validation. Use when implementing or reviewing TypeScript code, designing domain models and API contracts, handling external data, introducing generics, fixing type errors, or migrating JavaScript to TypeScript.
metadata:
  version: "1.0.1"
---

# Effective TypeScript

Apply the engineering principles of Dan Vanderkam's *Effective TypeScript*, second edition, to everyday software development. Prefer a small, readable implementation whose types communicate intent, prevent plausible mistakes, and accurately describe runtime behavior.

These are operational guidelines, not a requirement to maximize type complexity. Follow the repository's architecture, public contracts, supported TypeScript version, and tooling. Use plain TypeScript to express static type contracts. The runtime-validation example uses Valibot; follow the repository’s existing validation conventions in production. Do not introduce a validation dependency merely to implement a type-level pattern.

## Workflow

1. Inspect the surrounding code, project instructions, compiler settings, runtime, package manager, dependencies, and tests before editing.
2. Identify the domain concepts, invariants, trust boundaries, and failure cases involved in the change.
3. Choose the simplest types that express those constraints. Separate external representations from domain models when their semantics differ.
4. Implement behavior with ordinary JavaScript and TypeScript; parse external data before trusting it.
5. Add focused runtime tests and, when the public type contract is significant, compile-time tests.
6. Run the project's formatter, linter, type checker, and relevant tests. Report what actually ran and what could not run.

When reviewing code, prioritize concrete correctness risks over stylistic preferences. Explain the failure mode, point to the relevant code, and propose the smallest effective correction. Do not expand a task into an unrelated architectural refactor.

## 1. Understand what types guarantee

- Treat types as sets of possible values, not as nominal class identities.
- TypeScript is structurally typed. Matching shapes may be assignable even when their business meanings differ.
- Excess-property checks on object literals do not make object types exact. A previously assigned object can contain extra properties.
- Type annotations, assertions, `readonly`, brands, and most other type-only constructs are erased at runtime. Successful transpilation does not imply successful type checking.
- Do not assume a type guarantees authorization, uniqueness, existence, referential integrity, or a valid state transition. Enforce these with runtime logic and, where necessary, storage constraints and transactions.
- Use lowercase primitives (`string`, `number`, `boolean`) rather than wrapper types. Avoid `{}` and `Object` as substitutes for a specific object shape or `unknown`.

## 2. Keep the compiler strict

For new projects, start with the following type-safety options where supported:

```json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "noImplicitOverride": true,
    "verbatimModuleSyntax": true
  }
}
```

Adapt module settings and additional flags to the actual runtime and toolchain. Consider `erasableSyntaxOnly` when supported and appropriate for an erase-only runtime. This is a modern extension beyond the second edition of the book.

- Never disable strictness to make a change compile. Fix the model, implementation, or integration instead.
- Do not silently weaken repository-wide settings or introduce broad suppressions.
- Treat indexed access as potentially missing. Check the value before using it.
- Use `import type` for type-only imports where required by the toolchain.
- For legacy migrations, introduce stricter checks incrementally without expanding the current task beyond its agreed scope.

## 3. Model valid states and meaningful concepts

Prefer explicit alternatives over combinations of independent flags and optional properties. A discriminated union lets the compiler narrow state-specific data.

A loosely optional model permits contradictory states:

```ts
type LooseDeployment = {
  status: "pending" | "running" | "failed";
  url?: string;
  reason?: string;
};
```

Prefer a discriminated union:

```ts
type Deployment =
  | { status: "pending" }
  | { status: "running"; url: string }
  | { status: "failed"; reason: string };

function unreachable(_value: never): never {
  throw new Error("Unexpected deployment state");
}

function describe(deployment: Deployment): string {
  switch (deployment.status) {
    case "pending":
      return "Waiting";
    case "running":
      return deployment.url;
    case "failed":
      return deployment.reason;
    default:
      return unreachable(deployment);
  }
}
```

Use exhaustive branching for closed sets of states, commands, or events. Adding a variant should reveal consumers that need changes. Model unknown or future variants explicitly when interoperability requires them.

Use the same approach for expected business failures when callers need to handle them explicitly. Do not wrap every operation in a result type if ordinary exceptions already express the contract appropriately.

### Distinguish values with different meanings

Use branded types when accidental interchange of otherwise identical primitives is a credible risk. Construct them through a parser or a well-defined trusted factory rather than arbitrary casts.

```ts
declare const tenantIdBrand: unique symbol;
declare const workerIdBrand: unique symbol;

type TenantId = string & { readonly [tenantIdBrand]: true };
type WorkerId = string & { readonly [workerIdBrand]: true };

type DeployCommand = {
  tenantId: TenantId;
  workerId: WorkerId;
};

function deploy(command: DeployCommand): void {
  // Implement deployment using distinct domain identifiers.
}
```

Brands are compile-time distinctions, not runtime validation. Centralize their construction in a trusted factory that checks the required format before applying a narrowly justified assertion. Validate semantic identity and permissions separately. Do not brand every primitive indiscriminately.

## 4. Parse external data before trusting it

Treat HTTP bodies, JSON, configuration, environment variables, messages, files, and other untrusted or untyped inputs as `unknown`. Do not trust a generic return type or `as SomeType` to establish their validity.

An assertion does not validate data:

```ts
type User = { id: string; email: string };

const user = (await response.json()) as User;
```

Instead, parse at the boundary. This example uses Valibot:

```ts
import * as v from "valibot";

const UserSchema = v.object({
  id: v.string(),
  email: v.pipe(v.string(), v.email()),
});

type User = v.InferOutput<typeof UserSchema>;

const raw: unknown = await response.json();
const user = v.parse(UserSchema, raw);
```

- Prefer a schema-derived type when the runtime schema is the authoritative model. Distinguish input and output types when defaults or transformations change the representation.
- Handle expected invalid input explicitly. Throw only when that matches the caller's contract; otherwise use a non-throwing parsing API and map failures appropriately.
- Choose unknown-key behavior deliberately, considering compatibility and security.
- Keep schemas focused on boundary structure and value invariants. Check authorization, database-dependent invariants, and concurrency-sensitive rules separately.
- Avoid logging raw payloads or validation issues containing sensitive data.
- Parse at trust boundaries, not at every internal function call. Revalidate when trust or representation changes.
- Do not couple a pure domain model to a runtime schema merely to eliminate superficial duplication. Map between distinct representations when needed.

## 5. Let inference work

- Infer local variables, obvious implementation details, and contextually typed callbacks.
- Specify meaningful input and output contracts for exported functions or architectural boundaries when doing so prevents accidental API drift.
- Prefer a contextual function type for an entire callback rather than independently annotating every parameter.
- Build complete objects in one expression where practical. Avoid partially initialized objects that are patched later or forced into a type with assertions.
- Use separate names for values in different representations (`raw`, `parsed`, `command`). Narrow using ordinary control flow, discriminants, `typeof`, and explicit absence checks.
- Prefer `async`/`await` and simple collection operations when they clarify control flow and preserve inference.

```ts
const regions = ["eu", "us", "asia"] as const;
type Region = (typeof regions)[number];

const endpoints = {
  eu: "https://eu.example.com",
  us: "https://us.example.com",
  asia: "https://asia.example.com",
} satisfies Record<Region, string>;

```

Use `satisfies` to check a value against a contract while retaining useful inference; use `as const` for literal precision when the associated readonly inference is intended. Neither performs runtime validation or freezes an object.

## 6. Avoid unsound escape hatches

- Use `unknown` instead of `any` for values with an uncertain type. Narrow or parse before use.
- Prefer a checked assignment or annotation to `as T`. Assertions are not conversion or validation.
- Avoid double assertions (`as unknown as T`), unjustified non-null assertions (`!`), `@ts-ignore`, and `@ts-nocheck`.
- Use an assertion only when a real invariant cannot be expressed to the compiler with reasonable effort. Keep it local, document the proof, and test the boundary. Do not invent a type predicate merely to silence an error: user-defined predicates can lie.
- Isolate unavoidable `any` from legacy libraries or untyped integrations. Expose a narrower checked API to the rest of the application.
- Use `@ts-expect-error` for deliberate negative type tests or a documented temporary exception, not to conceal a defect.
- Account for mutable aliases and callbacks that may invalidate assumptions. Capture stable local values or avoid mutation when narrowing must remain valid.

```ts
function first<T>(items: readonly T[]): T | undefined {
  return items[0];
}
```

Do not replace the missing case with `items[0]!`. If absence is forbidden, use a non-empty tuple or perform a runtime check with an explicit failure path.

## 7. Make absence intentional

- Distinguish a missing property, a property explicitly set to `undefined`, and `null` when the domain or serialization format assigns them different meanings.
- Keep related nullable fields together when they are available or absent as a group.
- Avoid a loosely optional object for a lifecycle with mutually exclusive states. Use discriminated unions instead.
- Use explicit nullish checks or `??`, not truthiness, when `0`, `false`, or an empty string is a valid value.

```ts
type UpdateWorker = {
  // Omitted means unchanged; null means clear the description.
  description?: string | null;
};
```

Do not use `Partial<Entity>` as a universal update command. It often exposes fields that should not be writable or removes constraints that must remain enforced.

## 8. Prefer controlled mutation and explicit data flow

Use `readonly` inputs for functions that should not mutate caller-owned data. Prefer returning a new value rather than silently changing shared state.

```ts
type Worker = Readonly<{ id: WorkerId; name: string; active: boolean }>;

function activeWorkers(workers: readonly Worker[]): Worker[] {
  return workers.filter((worker) => worker.active);
}
```

`readonly` and `Readonly<T>` are shallow compile-time restrictions, not runtime freezing or protection from all aliases. Use immutable updates, defensive copies, or runtime freezing when the contract actually requires them. Local mutation is acceptable when ownership is clear and it simplifies an implementation.

## 9. Keep related types in sync without false coupling

- Derive types from a shared authoritative model when they are genuinely related. Use `Pick`, `Omit`, indexed access, mapped types, or schema operations rather than copying declarations.
- Prefer finite key unions and `Record<Key, Value>` to unrestricted string index signatures when the keys are known. For dynamic dictionaries, account for missing entries or use `Map` where appropriate.
- Use arrays and tuples for ordered numeric collections instead of ad hoc numeric index signatures.
- Keep domain entities, persistence records, and public DTOs separate if they have distinct lifecycles, visibility, or meaning. Do not expose internal fields by deriving a public response too broadly.
- Choose `interface` for intentionally extendable object contracts and `type` for unions, aliases, and type operations; either is acceptable for ordinary structural objects.

```ts
type Worker = {
  id: WorkerId;
  name: string;
  memory: number;
};

type WorkerPreview = Pick<Worker, "id" | "name">;
```

Prefer an explicit allowlist of public fields over a denylist that may expose newly introduced private fields.

## 10. Keep generics and type-level programming simple

- A generic parameter should express a useful relationship between inputs, outputs, or other parts of the contract. Do not add a parameter merely because a value could be generic.
- Prefer inference at call sites and use constraints only when an implementation or contract needs them.
- Use unions, mapped types, and conditional types when they simplify a real relationship. Prefer an ordinary union or function when advanced types add little value.
- Be deliberate about distributive conditional types, overload behavior, and template literal types. Test union inputs, edge cases, and inferred results.
- Name complicated type operations, keep their editor display readable, and avoid unbounded recursive computations.
- Consider code generation for large mechanical contracts instead of creating a fragile type-level interpreter.
- For a reusable library, accept only the constraints needed by the implementation and return a useful, predictable type. Avoid both overly broad contracts and needless restrictions on consumers.

## 11. Prefer standard JavaScript and honest declarations

- Prefer standard ECMAScript constructs and module APIs over TypeScript-specific runtime emit features when they provide equivalent behavior.
- Use literal unions or `as const` objects for finite sets where an enum is unnecessary. Do not rewrite existing enums without a compatibility reason.
- Use the runtime's supported APIs. Do not assume that Node.js globals or packages are available in Deno, workerd, a browser, or another runtime.
- Use bundled dependency declarations or compatible external declarations when available. Treat declaration files as contracts that may be wrong; investigate discrepancies instead of casting them away.
- Export types intentionally, including named types that consumers need. Keep private implementation details private.
- Prefer types generated from authoritative API or database specifications over manually duplicated external declarations when an appropriate generation workflow exists.
- Migrate JavaScript incrementally using the existing tooling (`checkJs`, JSDoc, `allowJs`, or module-by-module conversion). Keep migrated code meaningfully checked rather than annotating everything as `any`.

## 12. Test runtime behavior and type contracts

Test validation failures, malformed input, absent versus null values, unknown-key policy, defaults, state transitions, and domain constraints relevant to the change. Runtime tests must demonstrate behavior; a successful type check alone is insufficient.

Example of a framework-independent negative type test, using the branded IDs above:

```ts
function acceptTenant(id: TenantId): TenantId {
  return id;
}

function checkIdentifierTypes(tenantId: TenantId, workerId: WorkerId) {
  acceptTenant(tenantId);
  // @ts-expect-error WorkerId is not a TenantId.
  acceptTenant(workerId);
}
```

Place negative type tests in files that the type checker includes. Use the project's established type-test tool when available. Verify important inferred types, not just that code compiles. Do not execute compile-time-only negative tests as application logic.

Example runtime test using Vitest:

```ts
import { expect, it } from "vitest";

it("describes a failed deployment", () => {
  const deployment: Deployment = {
    status: "failed",
    reason: "Unexpected error",
  };

  expect(describe(deployment)).toBe("Unexpected error");
});
```

Examples are illustrative excerpts; reuse or import their referenced declarations in real modules. Each example demonstrates a separate principle rather than prescribing a single application architecture.
