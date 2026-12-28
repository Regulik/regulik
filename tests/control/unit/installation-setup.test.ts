import * as v from "valibot";
import { expect, test } from "vitest";
import {
  applicationsDomain,
  controlOrigin,
  type InitialDomains,
  type Installation,
  type InstallationSeed,
  parseInstallationSeed,
} from "../../../apps/control/src/installation/domain/installation.ts";
import type {
  InstallationRepository,
  InstallationTransaction,
} from "../../../apps/control/src/installation/service/repository.ts";
import type { ApplicationRepository } from "../../../apps/control/src/applications/service/repository.ts";
import {
  changeInstallationSettings,
  completeLoginInstallation,
  type SessionRevoker,
  setupInstallation,
  type SetupInstallationDependencies,
} from "../../../apps/control/src/installation/service/setup.ts";
import { installationRevision } from "../../../packages/contracts/installation.ts";

function revision(value: number) {
  return v.parse(installationRevision, value);
}

function setup(
  input: InstallationSeed,
  dependencies: SetupInstallationDependencies,
) {
  const parsed = parseInstallationSeed(input);
  if ("error" in parsed) return parsed;

  return setupInstallation(parsed.seed, dependencies);
}

function change(
  input: {
    controlOrigin?: string;
    applicationsDomain?: string;
    revision: number;
  },
  dependencies: SetupInstallationDependencies,
  sessions: SessionRevoker,
) {
  return changeInstallationSettings(
    {
      controlOrigin: input.controlOrigin === undefined
        ? undefined
        : v.parse(controlOrigin, input.controlOrigin),
      applicationsDomain: input.applicationsDomain === undefined
        ? undefined
        : v.parse(applicationsDomain, input.applicationsDomain),
      revision: revision(input.revision),
    },
    dependencies,
    sessions,
    { isActive: () => true },
  );
}

function fakeRepository(initial?: Installation) {
  let stored = initial;
  const inserted: InitialDomains[] = [];
  const writes: string[] = [];
  const repository: InstallationRepository = {
    current: () => stored,
    transaction(apply) {
      const tx: InstallationTransaction = {
        current: stored,
        insert(values) {
          writes.push("insert");
          inserted.push(values);
          stored = { ...values, revision: revision(1) };
          return stored;
        },
        update(values, expectedRevision) {
          if (!stored || stored.revision !== expectedRevision) {
            return undefined;
          }
          writes.push("update");
          stored = { ...values, revision: revision(stored.revision + 1) };
          return stored;
        },
      };
      return apply(tx);
    },
  };
  return { repository, inserted, current: () => stored, writes };
}

function dependencies(
  installationRepository: InstallationRepository,
  hasHostname: ApplicationRepository["hasHostname"] = () => false,
) {
  return {
    installationRepository,
    applicationRepository: { hasHostname },
  };
}

const stored: Installation = {
  controlOrigin: v.parse(controlOrigin, "admin.example.com"),
  applicationsDomain: v.parse(applicationsDomain, "apps.example.com"),
  revision: revision(1),
};

test("existing stored installation is returned at startup without writes", () => {
  // Arrange
  const repo = fakeRepository(stored);

  // Act
  const result = setup({
    origin: "other.example.com",
    domain: "other.example.com",
  }, dependencies(repo.repository));

  // Assert
  expect(result).toEqual({ installation: stored });
  expect(repo.writes).toHaveLength(0);
});

test("startup without files writes no installation row", () => {
  const repo = fakeRepository();
  const result = setup({}, dependencies(repo.repository));
  expect(result).toEqual({ installation: undefined });
  expect(repo.current()).toBeUndefined();
  expect(repo.writes).toHaveLength(0);
});

test.for([
  { domain: "custom-apps.example.net" },
  { origin: "admin.example.com:8443" },
  { origin: "127.0.0.1:8443" },
])(
  "partial credential file pair %j returns incomplete without writes",
  (seed) => {
    const repo = fakeRepository();
    const result = setup(seed, dependencies(repo.repository));
    expect(result).toEqual({ error: "incomplete" });
    expect(repo.current()).toBeUndefined();
    expect(repo.writes).toHaveLength(0);
  },
);

test("startup with both files writes explicit pair from files", () => {
  // Arrange
  const repo = fakeRepository();

  // Act
  const result = setup({
    origin: "admin.example.com",
    domain: "custom-apps.example.net",
  }, dependencies(repo.repository));

  // Assert
  expect(result).toEqual({
    installation: {
      controlOrigin: "admin.example.com",
      applicationsDomain: "custom-apps.example.net",
      revision: 1,
    },
  });
});

test("startup overlap and hostname conflict on seed origin return typed errors without writes", () => {
  // Arrange
  const overlapRepo = fakeRepository();
  const conflictRepo = fakeRepository();

  // Act & Assert
  expect(
    setup(
      { origin: "apps.example.com", domain: "apps.example.com" },
      dependencies(overlapRepo.repository),
    ),
  ).toEqual({ error: "overlap" });
  expect(
    setup(
      { origin: "taken.example.com", domain: "apps.example.com" },
      dependencies(conflictRepo.repository, () => true),
    ),
  ).toEqual({ error: "application_hostname_conflict" });
  expect(overlapRepo.writes).toHaveLength(0);
  expect(conflictRepo.writes).toHaveLength(0);
});

test.for([
  "https://admin.example.com",
  "http://admin.example.com",
  "admin.example.com/",
])("seed origin with scheme or path %s fails validation", (origin) => {
  // Arrange
  const repo = fakeRepository(stored);

  // Act
  const result = setup({ origin }, dependencies(repo.repository));

  // Assert
  expect(result).toEqual({ error: "invalid_origin" });
  expect(repo.writes).toHaveLength(0);
});

test("first login derives domain from full origin hostname when no domain seed", () => {
  // Arrange
  const repo = fakeRepository();

  // Act
  const result = completeLoginInstallation(
    v.parse(controlOrigin, "admin.example.com:8443"),
    dependencies(repo.repository),
  );

  // Assert
  expect(result).toMatchObject({
    firstLogin: true,
    installation: { applicationsDomain: "apps.admin.example.com" },
  });
});

test("failed domain derivation inserts nothing", () => {
  // Arrange
  const repo = fakeRepository();

  // Act
  const result = completeLoginInstallation(
    v.parse(controlOrigin, "localhost:8443"),
    dependencies(repo.repository),
  );

  // Assert
  expect(result).toEqual({ error: "domain_required" });
  expect(repo.inserted).toHaveLength(0);
  expect(repo.current()).toBeUndefined();
});

test("concurrent completion after first insert reuses row without inserting again", () => {
  // Arrange
  const repo = fakeRepository();
  const candidate = v.parse(controlOrigin, "admin.example.com");
  completeLoginInstallation(
    candidate,
    dependencies(repo.repository),
  );

  // Act
  const second = completeLoginInstallation(
    candidate,
    dependencies(repo.repository),
  );

  // Assert
  expect(second).toEqual({
    installation: {
      controlOrigin: "admin.example.com",
      applicationsDomain: "apps.admin.example.com",
      revision: 1,
    },
    firstLogin: false,
  });
  expect(repo.inserted).toHaveLength(1);
});

test("configured installation rejects mismatching candidate origin", () => {
  // Arrange
  const repo = fakeRepository(stored);

  // Act
  const result = completeLoginInstallation(
    v.parse(controlOrigin, "other.example.com"),
    dependencies(repo.repository),
  );

  // Assert
  expect(result).toEqual({ error: "origin_conflict" });
  expect(repo.current()).toBe(stored);
});

test("changeInstallationSettings enforces revision and overlap and revokes sessions on origin change", () => {
  // Arrange
  const repo = fakeRepository(stored);
  const deps = dependencies(repo.repository);
  let revoked = 0;
  const ports = {
    revokeAllSessions: () => {
      revoked += 1;
    },
  };

  // Act & Assert
  expect(
    change(
      {
        applicationsDomain: "new.example.net",
        revision: 99,
      },
      deps,
      ports,
    ),
  ).toEqual({ error: "revision_conflict" });
  expect(
    change(
      {
        applicationsDomain: "admin.example.com",
        revision: 1,
      },
      deps,
      ports,
    ),
  ).toEqual({ error: "overlap" });
  expect(revoked).toBe(0);

  const changed = change(
    {
      controlOrigin: "new-admin.example.com",
      applicationsDomain: "new.example.net",
      revision: 1,
    },
    deps,
    ports,
  );
  expect(changed).toEqual({
    installation: {
      controlOrigin: "new-admin.example.com",
      applicationsDomain: "new.example.net",
      revision: 2,
    },
    originChanged: true,
  });
  expect(revoked).toBe(1);
});

test("ruli domain origin and domain apps update each field independently", () => {
  // Arrange
  const repo = fakeRepository(stored);
  const deps = dependencies(repo.repository);
  let revoked = 0;
  const ports = {
    revokeAllSessions: () => {
      revoked += 1;
    },
  };

  // Act
  const appsOnly = change(
    { applicationsDomain: "other-apps.example.net", revision: 1 },
    deps,
    ports,
  );
  const originOnly = change(
    { controlOrigin: "new-control.example.com", revision: 2 },
    deps,
    ports,
  );

  // Assert
  expect(appsOnly).toMatchObject({
    originChanged: false,
    installation: {
      controlOrigin: "admin.example.com",
      applicationsDomain: "other-apps.example.net",
      revision: 2,
    },
  });
  expect(originOnly).toMatchObject({
    originChanged: true,
    installation: {
      controlOrigin: "new-control.example.com",
      applicationsDomain: "other-apps.example.net",
      revision: 3,
    },
  });
  expect(revoked).toBe(1);
});
