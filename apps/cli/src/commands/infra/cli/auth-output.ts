import type { Login } from "../control-api/responses.ts";
import {
  badge,
  createUi,
  type Terminal,
} from "../../../shared/infra/cli/ui.ts";
import type { Reply } from "../control-api/request.ts";
import type { Output } from "./output.ts";
import {
  installationSummaryLines,
  isolationExplanationLines,
} from "./domain-output.ts";

interface SessionHost {
  name: string;
  base: string;
}

export function formatLogin(
  { name, base }: SessionHost,
  terminal: Terminal,
  installation?: Login["installation"],
): string {
  const ui = createUi(terminal);

  return ui.page(
    ui.header(name, base, badge("Signed in", true)),
    ui.success("Signed in"),
    installation
      ? ui.bold("Installation addresses") + "\n" +
        installationSummaryLines(installation)
      : "",
    installation ? isolationExplanationLines(installation) : "",
    ui.command("ruli app list"),
  );
}

export function formatLogout(
  { name, base }: SessionHost,
  terminal: Terminal,
): string {
  const ui = createUi(terminal);

  return ui.page(
    ui.header(name, base, badge("Signed out", false)),
    ui.success("Signed out"),
    ui.command("ruli auth login"),
  );
}

type AuthAction = "login" | "logout";

export function reportAuthResponse(
  output: Output,
  reply: Reply<Login | { status: "signed out" }>,
  host: SessionHost,
  action: AuthAction,
): void {
  if (!reply.ok) {
    const message = action === "login"
      ? "Login failed"
      : "Remote logout failed";
    return output.fail(message, `ruli auth ${action}`);
  }

  if (action === "login") {
    output.reportResponse(
      reply,
      (data, terminal) => {
        const installation = data.status === "authenticated" && data.firstLogin
          ? data.installation
          : undefined;
        return formatLogin(host, terminal, installation);
      },
    );
    return;
  }

  output.reportResponse(
    reply,
    (_, terminal) => formatLogout(host, terminal),
  );
}
