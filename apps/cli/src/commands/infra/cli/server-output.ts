import {
  badge,
  createUi,
  type Terminal,
} from "../../../shared/infra/cli/ui.ts";
import type { InstallProgress } from "../../../server/service/install.ts";

export class ServerProgress implements InstallProgress {
  readonly #ui: ReturnType<typeof createUi>;
  #started = false;

  constructor(terminal: Terminal) {
    this.#ui = createUi(terminal);
  }

  report(message: string, seconds?: number): void {
    const ui = this.#ui;
    if (!this.#started) {
      console.error("\n  " + ui.bold("Installing Regulik") + "\n");
      this.#started = true;
    }

    const elapsed = seconds === undefined ? "" : " · " + seconds + "s";
    console.error("  " + ui.renderBadge(badge(message + "…" + elapsed, false)));
  }
}

export function serverReady(url: string): { url: string; commands: string[] } {
  return {
    url,
    commands: ["ruli host add my-regulik --url " + url, "ruli auth login"],
  };
}

export function formatServerReady(
  { url, commands }: { url: string; commands: readonly string[] },
  terminal: Terminal,
): string {
  const ui = createUi(terminal);
  return ui.page(
    ui.header("Regulik", url, badge("Ready", true)),
    ui.success("Server installed"),
    [
      "  " + ui.bold("Connect from your computer"),
      ...commands.map((command) => ui.command(command)),
    ].join("\n"),
  );
}
