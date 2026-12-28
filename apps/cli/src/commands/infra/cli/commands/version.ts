import { Command as CliCommand } from "jsr:@cliffy/command@1.3.1";
import { createUi } from "../../../../shared/infra/cli/ui.ts";
import type { GlobalOptions } from "../context.ts";
import { createOutput } from "../output.ts";

export interface BuildInfo {
  version: string;
  commit: string;
}

function versionCommand(info: BuildInfo) {
  return new CliCommand<GlobalOptions>()
    .description("Show the CLI version, commit, platform and architecture.")
    .example("Build information", "ruli version --json")
    .action((options) => {
      const build = {
        ...info,
        platform: Deno.build.os,
        architecture: Deno.build.arch === "aarch64" ? "arm64" : "amd64",
      };

      createOutput(!!options.json).print(build, (data, terminal) => {
        const ui = createUi(terminal);

        return ui.page(
          ui.section("ruli " + data.version, {
            Commit: data.commit,
            Platform: data.platform,
            Architecture: data.architecture,
          }),
        );
      });
    });
}

export { versionCommand };
