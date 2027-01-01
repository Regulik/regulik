// Sample data rendered by the real ruli formatters.
import type * as app from "../../apps/cli/src/commands/infra/cli/app-output.ts";
import type { formatDeployment } from "../../apps/cli/src/commands/infra/cli/deploy-output.ts";
import type { formatHostList } from "../../apps/cli/src/commands/infra/cli/host-output.ts";
import type { formatServerReady } from "../../apps/cli/src/commands/infra/cli/server-output.ts";

interface Formatters {
  formatAppList: typeof app.formatAppList;
  formatAppStatus: typeof app.formatAppStatus;
  formatTokenCreated: typeof app.formatTokenCreated;
  formatDeployment: typeof formatDeployment;
  formatHostList: typeof formatHostList;
  formatServerReady: typeof formatServerReady;
}

export interface Sample {
  id: string;
  title: string;
  command: string;
  // Plain text for the pages.
  output: string;
  // The same text with the colors of a terminal, for the home page.
  ansi: string;
}

const releaseId = "019b7a10-4c2e-7d31-9a55-1f0c8e2b6a47";

const demo = {
  id: "019b7a10-1111-7000-8000-000000000001",
  name: "demo",
  domain: { hostname: "demo.apps.example.com", state: "pending" },
  url: "https://demo.apps.example.com",
  status: "ready",
  activeReleaseId: releaseId,
  revision: 1,
  tokenGeneration: 1,
  createdAt: "2026-12-30T12:00:00.000Z",
} as never;

function render(format: Formatters, color: boolean) {
  const terminal = { columns: 80, color };
  const samples: [string, string, string, string][] = [
    [
      "server-install",
      "Install",
      "ruli server install",
      format.formatServerReady(
        {
          url: "https://deploy.example.com",
          commands: [
            "ruli host add my-regulik --url https://deploy.example.com",
            "ruli auth login",
          ],
        },
        terminal,
      ),
    ],
    [
      "host-list",
      "Hosts",
      "ruli host list",
      format.formatHostList(
        [{
          name: "my-regulik",
          url: "https://deploy.example.com",
          active: true,
        }] as never,
        terminal,
      ),
    ],
    [
      "token-create",
      "Token",
      "ruli app token create demo --create",
      format.formatTokenCreated(
        {
          application: {
            ...(demo as object),
            status: "registered",
            activeReleaseId: null,
            revision: 0,
          },
          token: "<your-86-character-deploy-token>",
        } as never,
        terminal,
      ),
    ],
    [
      "deploy",
      "Deploy",
      "ruli deploy demo ./dist/worker.js",
      format.formatDeployment(
        {
          application: "demo",
          releaseId,
          revision: 1,
          status: "applied",
          url: "https://demo.apps.example.com",
        } as never,
        terminal,
      ),
    ],
    [
      "app-status",
      "Status",
      "ruli app status demo",
      format.formatAppStatus(demo, terminal),
    ],
    [
      "app-list",
      "List",
      "ruli app list",
      format.formatAppList([demo], terminal),
    ],
  ];

  return samples.map(([id, title, command, output]) => ({
    id,
    title,
    command,
    output: output.replace(/^\n+|\n+$/g, ""),
  }));
}

export function sampleOutputs(format: Formatters): Sample[] {
  const colored = render(format, true);

  return render(format, false).map((sample, index) => ({
    ...sample,
    ansi: colored[index]?.output ?? sample.output,
  }));
}
