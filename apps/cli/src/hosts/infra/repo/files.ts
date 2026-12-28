import { dirname, join } from "node:path";
import * as v from "valibot";
import { hostsSchema } from "../../domain/hosts.ts";
import type { ProfileStore } from "../../service/profile.ts";

const sessionSchema = v.object({
  origin: v.string(),
  cookie: v.pipe(v.string(), v.nonEmpty()),
});

export function profileFiles(): ProfileStore {
  const directory = ensureProfileDirectory();
  const hostsPath = join(directory, "hosts.json");
  const lockPath = join(directory, ".lock");
  const sessionPath = (name: string) => join(directory, name + ".session");

  return {
    locked: (apply) => withProfileLock(lockPath, apply),

    loadHosts() {
      const raw = readIfExists(hostsPath);
      if (raw === undefined) return { hosts: {} };

      return v.parse(hostsSchema, JSON.parse(raw));
    },

    saveHosts(state) {
      writeJsonAtomically(hostsPath, state);
    },

    session(name) {
      const raw = readIfExists(sessionPath(name));
      return raw === undefined ? undefined : parseSession(raw);
    },

    saveSession(name, session) {
      writeJsonAtomically(sessionPath(name), session);
    },

    removeSession(name) {
      const path = sessionPath(name);
      if (readIfExists(path) !== undefined) Deno.removeSync(path);
    },
  };
}

function configRoot() {
  const config = Deno.env.get("XDG_CONFIG_HOME");
  if (config?.startsWith("/")) return config;

  const home = Deno.env.get("HOME");
  if (!home) throw new Error("Set HOME or an absolute XDG_CONFIG_HOME");

  return join(home, ".config");
}

function ensureProfileDirectory() {
  const directory = join(configRoot(), "ruli");
  Deno.mkdirSync(directory, { recursive: true, mode: 0o700 });

  const info = Deno.lstatSync(directory);
  const isPrivate = info.mode !== null && (info.mode & 0o077) === 0;
  if (!info.isDirectory || info.uid !== Deno.uid() || !isPrivate) {
    throw new Error("Expected private ruli config directory (0700)");
  }

  return directory;
}

function withProfileLock<T>(path: string, apply: () => T): T {
  // Never unlink the lock file. All processes must lock the same inode.
  using lock = Deno.openSync(path, {
    create: true,
    read: true,
    write: true,
    mode: 0o600,
  });
  lock.lockSync(true);

  return apply();
}

function readIfExists(path: string) {
  try {
    return Deno.readTextFileSync(path);
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) return undefined;
    throw error;
  }
}

function writeJsonAtomically(path: string, value: object) {
  const json = JSON.stringify(value);
  const temp = Deno.makeTempFileSync({ dir: dirname(path) });

  Deno.writeTextFileSync(temp, json, { mode: 0o600 });
  Deno.renameSync(temp, path);
}

function parseSession(raw: string) {
  // Legacy cookies have no trusted origin. Never infer it from hosts.json.
  try {
    const result = v.safeParse(sessionSchema, JSON.parse(raw));
    return result.success ? result.output : undefined;
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}
