import type { Login } from "../../control-api/responses.ts";
import { Command as CliCommand } from "jsr:@cliffy/command@1.3.1";
import {
  type Dependencies,
  type GlobalOptions,
  help,
  isInteractive,
  operatorContext,
} from "../context.ts";
import { reportAuthResponse } from "../auth-output.ts";
import { createOutput } from "../output.ts";
import { Input, Secret } from "jsr:@cliffy/prompt@1.3.1";
import type { profile } from "../../../../hosts/service/profile.ts";
import { type ControlClient, controlClient } from "../../control-api/client.ts";
import type { Reply } from "../../control-api/request.ts";

function authCommand(deps: Dependencies) {
  return new CliCommand<GlobalOptions>()
    .description("Manage your operator session.")
    .action(help)
    .command("login", "Sign in interactively with your email and password.")
    .example("Sign in", "ruli auth login --json")
    .action(async (options) => {
      const output = createOutput(!!options.json);
      if (!isInteractive()) {
        return output.fail("Login requires an interactive terminal");
      }

      let host: Host | undefined;
      try {
        host = deps.profile().select();
        reportAuthResponse(output, await login(host), host, "login");
      } catch (error) {
        output.fail(
          error instanceof Error ? error.message : "Login failed",
          host && "ruli auth login",
        );
      }
    })
    .command("logout", "End the session and delete the local session cookie.")
    .example("Sign out", "ruli auth logout --json")
    .action(async (options) => {
      const output = createOutput(!!options.json);
      let host: Host | undefined;
      try {
        const context = operatorContext(deps, options);
        host = context.host;
        reportAuthResponse(
          context.output,
          await logout(context.client, host),
          host,
          "logout",
        );
      } catch (error) {
        output.fail(
          error instanceof Error ? error.message : "Logout failed",
          host && "ruli auth logout",
        );
      }
    }).reset();
}

export { authCommand };

type Host = ReturnType<ReturnType<typeof profile>["select"]>;

function sessionCookie(response: Response): string | undefined {
  return response.headers.getSetCookie().find((value) =>
    value.startsWith("__Secure-better-auth.session_token=")
  )?.split(";")[0];
}

async function login(host: Host): Promise<Reply<Login>> {
  const email = await Input.prompt({
    message: `Email for ${host.name} (${host.base})`,
    writer: Deno.stderr,
  });

  if (!email) throw new Error("Email required");

  const password = await Secret.prompt({
    message: "Password",
    writer: Deno.stderr,
  });

  const reply = await controlClient(host.base).login(email, password);
  if (!reply.ok) return reply;

  const cookie = sessionCookie(reply.response);
  if (!cookie) throw new Error("Login failed");

  host.login(cookie);
  return reply;
}

async function logout(
  client: ControlClient,
  host: Host,
): Promise<Reply<{ status: "signed out" }>> {
  const reply = await client.logout();
  if (!reply.ok) return reply;

  host.logout();
  return { ...reply, data: { status: "signed out" } };
}
