import {
  readFailure,
  readStatus,
  readToken,
} from "../../../apps/cli/src/commands/infra/control-api/responses.ts";
import { expect, test } from "vitest";
import {
  appFailure,
  formatAppList,
  formatAppStatus,
  formatTokenCreated,
  formatTokenRotated,
} from "../../../apps/cli/src/commands/infra/cli/app-output.ts";

const terminal = { columns: 80, color: false };
const blog = readStatus({
  id: "app-99",
  name: "blog",
  domain: { hostname: "blog.example.com", state: "pending" },
  url: "https://blog.example.com",
  status: "ready",
  revision: 12,
  activeReleaseId: "rel-12",
  tokenGeneration: 3,
  createdAt: "2026-12-18T14:32:00.000Z",
});
const draft = readStatus({
  ...blog,
  id: "app-100",
  name: "playground",
  domain: { hostname: "playground.example.com", state: "pending" },
  url: "https://playground.example.com",
  status: "registered",
  revision: 0,
  activeReleaseId: null,
});

test("list aligns revisions and counts both application states", () => {
  // Arrange
  const apps = [blog, draft];

  // Act
  const output = formatAppList(apps, terminal);

  // Assert
  expect(output.trim()).toBe(
    `Applications                                       2 total

  NAME        STATUS        REVISION  DOMAIN      URL
  blog        ● Ready             12  ○ Pending   https://blog.example.com
  playground  ○ Registered         —  ○ Pending   https://playground.example.com

  1 ready · 1 registered`,
  );
});

test("a narrow terminal keeps each URL intact below the application", () => {
  // Arrange
  const narrow = { columns: 36, color: false };

  // Act
  const output = formatAppList([blog], narrow);

  // Assert
  expect(output).toContain("blog  ● Ready · rev 12\n    " + blog.url);
  expect(output.split("\n").every((line) => line.length <= narrow.columns))
    .toBe(true);
});

test("list reports an active domain apart from a missing release", () => {
  // Arrange
  const app = {
    ...draft,
    domain: { ...draft.domain, state: "active" as const },
  };

  // Act
  const output = formatAppList([app], terminal);

  // Assert
  expect(output).toContain("○ Registered         —  ● Active");
});

test("empty list suggests registering a new application", () => {
  // Arrange
  const apps: typeof blog[] = [];

  // Act
  const output = formatAppList(apps, terminal);

  // Assert
  expect(output).toContain("$ ruli deploy demo --create");
});

test("registered application suggests deploying to its existing name", () => {
  // Arrange
  const app = draft;

  // Act
  const output = formatAppStatus(app, terminal);

  // Assert
  expect(output).toContain("No releases yet.");
  expect(output).toContain("$ ruli deploy playground\n");
  expect(output).not.toContain("Deployment");
});

test("a color terminal shows a green ready marker and a clickable URL", () => {
  // Arrange
  const tty = { ...terminal, color: true };

  // Act
  const output = formatAppStatus(blog, tty);

  // Assert
  expect(output).toContain("\x1b[32m●");
  expect(output).toContain("\x1b]8;;" + blog.url);
});

test("token creation shows the registered app and one uninterrupted secret", () => {
  // Arrange
  const token = "aB_9-".repeat(17) + "A";
  const data = readToken({
    application: { ...draft, tokenGeneration: 1 },
    token,
  });

  // Act
  const output = formatTokenCreated(data, { columns: 36, color: true });

  // Assert
  expect(output).toContain("playground");
  expect(output).toContain("Registered");
  expect(output).toContain("Deploy token created");
  expect(output).toContain("Generation 1");
  expect(output).toContain("Save this token now");
  expect(output.split(token)).toHaveLength(2);
  expect(output).not.toContain("revoked");
});

test("rotation confirms revocation of the previous token", () => {
  // Arrange
  const token = "b".repeat(86);
  const data = readToken({ application: blog, token });

  // Act
  const output = formatTokenRotated(data, terminal);

  // Assert
  expect(output).toContain("Deploy token rotated");
  expect(output).toContain("The previous token has been revoked.");
  expect(output).toContain("Generation 3");
  expect(output.split(token)).toHaveLength(2);
});

test("ready status card aligns deployment and application fields in UTC", () => {
  // Arrange
  const app = blog;

  // Act
  const output = formatAppStatus(app, terminal);

  // Assert
  expect(output.slice(1, -1)).toBe(
    `  ● blog                                       Ready
    https://blog.example.com

  Deployment
    Revision       12
    Release        rel-12

  Application
    ID             app-99
    Domain         ○ Pending
    Created        18 Dec 2026, 14:32 UTC
    Token gen.     3`,
  );
});

test("narrow status card moves the badge and long field values onto new lines", () => {
  // Arrange
  const app = readStatus({
    ...blog,
    name: "customer-portal-app",
    activeReleaseId: "rel-0123456789abcdef",
  });
  const narrow = { columns: 29, color: false };

  // Act
  const output = formatAppStatus(app, narrow);

  // Assert
  expect(output.slice(1, -1)).toBe(
    `  ● customer-portal-app
    Ready
    https://blog.example.com

  Deployment
    Revision       12
    Release
      rel-0123456789abcdef

  Application
    ID             app-99
    Domain         ○ Pending
    Created
      18 Dec 2026, 14:32 UTC
    Token gen.     3`,
  );
});

test("narrow list separates a long registered name from its badge", () => {
  // Arrange
  const narrow = { columns: 30, color: false };

  // Act
  const output = formatAppList([draft], narrow);

  // Assert
  expect(output.slice(1, -1)).toBe(
    `  Applications         1 total

  playground
    ○ Registered · rev —
    https://playground.example.com
    Domain ○ Pending

  0 ready · 1 registered`,
  );
});

test("unauthorized failure suggests logging in to the selected host", () => {
  // Arrange
  const formatFailure = appFailure("blog");
  const error = { code: "UNAUTHORIZED", token: "private-token" };

  // Act
  const output = formatFailure(error, 401, terminal);

  // Assert
  expect(output.slice(1, -1)).toBe(
    `  ✗ Authentication is missing or invalid.
    UNAUTHORIZED

    $ ruli auth login`,
  );
  expect(output).not.toContain("private-token");
});

test("token conflict failure points to rotation", () => {
  // Arrange
  const formatFailure = appFailure("blog");

  // Act
  const output = formatFailure({ code: "TOKEN_EXISTS" }, 409, terminal);

  // Assert
  expect(output.slice(1, -1)).toBe(
    `  ✗ A deploy token already exists. Rotate it to issue a new one.
    TOKEN_EXISTS

    $ ruli app token rotate blog`,
  );
});

test.for([
  { code: "TOKEN_MISSING", command: "ruli app token create blog" },
  {
    code: "TOKEN_GENERATION_CONFLICT",
    command: "ruli app status blog",
  },
  {
    code: "TOKEN_ALREADY_CREATED",
    command: "ruli app status blog",
  },
  {
    code: "TOKEN_ALREADY_ROTATED",
    command: "ruli app status blog",
  },
])(
  "token recovery hint for $code includes the app",
  ({ code, command }) => {
    // Arrange
    const formatFailure = appFailure("blog");

    // Act
    const output = formatFailure({ code }, 409, terminal);

    // Assert
    expect(output).toContain("$ " + command);
  },
);

test("publication failure renders the returned application and status command", () => {
  // Arrange
  const formatFailure = appFailure();
  const error = {
    code: "PUBLICATION_UNAVAILABLE",
    application: draft,
  };

  // Act
  const output = formatFailure(readFailure(error, 503), 503, terminal);

  // Assert
  expect(output.slice(1, -1)).toBe(
    `  ○ playground                            Registered
    https://playground.example.com

  ✗ The application is registered but publication is unavailable.
    PUBLICATION_UNAVAILABLE

    $ ruli app status playground`,
  );
});

test("publication failure without valid app metadata still uses the requested name", () => {
  // Arrange
  const formatFailure = appFailure("blog");
  const error = {
    code: "PUBLICATION_UNAVAILABLE",
    application: { name: "\x1b[2J" },
  };

  // Act
  const output = formatFailure(readFailure(error, 503), 503, terminal);

  // Assert
  expect(output.slice(1, -1)).toBe(
    `  ✗ The application is registered but publication is unavailable.
    PUBLICATION_UNAVAILABLE

    $ ruli app status blog`,
  );
});

test("a rejected deployment prints the detail below the error code", () => {
  // Arrange
  const formatFailure = appFailure("blog");
  const error = {
    code: "BUNDLE_REJECTED",
    detail:
      "Error: Failed to start Worker: Uncaught SyntaxError: Unexpected end of input",
  };

  // Act
  const output = formatFailure(readFailure(error, 422), 422, terminal);

  // Assert
  expect(output.slice(1, -1)).toBe(
    `  ✗ Error in your bundle: it cannot be started. Fix the code and deploy again.
    BUNDLE_REJECTED
    Error: Failed to start Worker: Uncaught SyntaxError: Unexpected end of input`,
  );
});

test("unrecognized failure reports HTTP status without echoing response fields", () => {
  // Arrange
  const formatFailure = appFailure("blog");
  const error = { code: "UPSTREAM_PRIVATE_CODE", token: "private-token" };

  // Act
  const output = formatFailure(error, 502, terminal);

  // Assert
  expect(output.slice(1, -1)).toBe("  ✗ Request failed (HTTP 502).");
});

test("a rejected bundle shows its reason without control characters", () => {
  // Arrange
  const reply = {
    code: "HEALTH_CHECK_FAILED",
    statusCode: "UNPROCESSABLE_ENTITY",
    detail: "Error: boom\u001b[2J",
  };

  // Act
  const output = appFailure("blog")(readFailure(reply, 422), 422, terminal);

  // Assert
  expect(output).toContain("Error: boom [2J");
  expect(output).not.toContain("\u001b");
});

test("a detail on any other error is dropped", () => {
  // Arrange
  const reply = { code: "UNAUTHORIZED", detail: "private" };

  // Act
  const failure = readFailure(reply, 401);

  // Assert
  expect(failure).toEqual({ code: "UNAUTHORIZED" });
});
