import type { InstallProgress } from "../service/install.ts";

export class InstallationError extends Error {}

export function exists(path: string): boolean {
  try {
    Deno.lstatSync(path);
    return true;
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) return false;
    throw error;
  }
}

function command(
  program: string,
  args: string[],
  stdout: "piped" | "null",
): Deno.Command {
  return new Deno.Command("/usr/" + program, {
    args,
    clearEnv: true,
    cwd: "/",
    env: {
      LC_ALL: "C",
      HOME: "/root",
      PATH: "/usr/sbin:/usr/bin:/sbin:/bin",
      DEBIAN_FRONTEND: "noninteractive",
    },
    stdin: "null",
    stdout,
    stderr: "null",
  });
}

export class Progress {
  readonly #log: InstallProgress | undefined;
  constructor(log?: InstallProgress) {
    this.#log = log;
  }

  step(message: string): void {
    this.#log?.report(message);
  }

  // Only report fixed stage names. Arguments and subprocess output can
  // contain sensitive data and must never appear in the progress stream.
  async run(
    message: string,
    program: string,
    args: string[],
    failure: string,
    capture = false,
  ): Promise<string> {
    this.step(message);
    const started = performance.now();
    const timer = this.#log && setInterval(() => {
      const seconds = Math.floor((performance.now() - started) / 1000);
      this.#log?.report(message, seconds);
    }, 15000);
    try {
      const result = await command(program, args, capture ? "piped" : "null")
        .output();
      if (!result.success) {
        throw new InstallationError(failure + " (exit " + result.code + ")");
      }
      return capture ? new TextDecoder().decode(result.stdout).trim() : "";
    } finally {
      clearInterval(timer);
    }
  }
}

export function run(
  program: string,
  args: string[],
  failure: string,
  allowed: number[] = [],
): string {
  const result = command(program, args, "piped").outputSync();
  if (allowed.includes(result.code)) return "";
  if (!result.success) {
    throw new InstallationError(failure + " (exit " + result.code + ")");
  }
  return new TextDecoder().decode(result.stdout).trim();
}
