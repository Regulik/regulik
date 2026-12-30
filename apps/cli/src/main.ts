import { commandTree } from "./commands/infra/cli/command-tree.ts";
import { bundle } from "./deployments/infra/bundle.ts";
import { profileFiles } from "./hosts/infra/repo/files.ts";
import { profile } from "./hosts/service/profile.ts";
import { createOutput } from "./commands/infra/cli/output.ts";
import type { BuildInfo } from "./commands/infra/cli/commands/version.ts";
import { LinuxInstaller } from "./server/infra/linux.ts";

export async function main(
  info: BuildInfo,
  sources?: Record<string, string>,
): Promise<void> {
  if (Deno.args[0] === "--version" && Deno.args.length === 1) {
    console.log("ruli " + info.version);
    return;
  }
  try {
    const cli = commandTree(info, {
      profile: () => profile(profileFiles()),
      bundle,
      installer: new LinuxInstaller(info.commit, sources),
    });

    if (Deno.args.includes("--json")) cli.throwErrors();
    await cli.parse(Deno.args);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Command failed";
    createOutput(Deno.args.includes("--json")).fail(message);
  }
}
if (import.meta.main) await main({ version: "0.0.0", commit: "source" });
