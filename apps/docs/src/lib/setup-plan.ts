// Pure logic of the setup planner. It applies the installer's own rules.
import * as v from "valibot";
import {
  overlapsApplications,
  serverConfiguration,
} from "../../../../packages/contracts/server-configuration.ts";
import { applicationName } from "../../../../packages/contracts/application.ts";

export interface SetupInput {
  deployHostname: string;
  applicationsDomain: string;
  address: string;
  adminEmail: string;
  application: string;
}

export interface SetupStep {
  title: string;
  where: string;
  code: string;
}

export type SetupPlan = { errors: string[] } | { steps: SetupStep[] };

const ipv4 = v.pipe(v.string(), v.ipv4());

export function setupPlan(input: SetupInput): SetupPlan {
  const { deployHostname, applicationsDomain, adminEmail } = input;
  const errors: string[] = [];

  const server = v.safeParse(serverConfiguration, {
    deployHostname,
    applicationsDomain,
    adminEmail,
  });
  if (!server.success) {
    errors.push(
      "Check " + server.issues.map((issue) => issue.path?.[0]?.key).join(", "),
    );
  } else if (overlapsApplications(server.output)) {
    errors.push("deployHostname overlaps applicationsDomain");
  }
  if (!v.is(ipv4, input.address)) errors.push("Enter the public IPv4 address");
  if (!v.is(applicationName, input.application)) {
    errors.push("Invalid or reserved application name");
  }
  if (errors.length) return { errors };

  const url = "https://" + deployHostname;
  const app = input.application;

  return {
    steps: [
      {
        title: "DNS records",
        where: "At your DNS provider",
        code: `${deployHostname}    A    ${input.address}\n` +
          `*.${applicationsDomain}    A    ${input.address}`,
      },
      {
        title: "Install the server",
        where: "On the VM, as root",
        code:
          "curl -fsSL https://github.com/Regulik/regulik/releases/latest/download/install.sh | sh\n" +
          'export PATH="$HOME/.local/bin:$PATH"\n' +
          "cat > install.json <<'JSON'\n" +
          JSON.stringify(
            { deployHostname, applicationsDomain, adminEmail },
            null,
            2,
          ) +
          "\nJSON\n" +
          "ruli server install --config install.json",
      },
      {
        title: "Sign in and register the app",
        where: "On your computer, with ruli installed",
        code: `ruli host add my-regulik --url ${url}\n` +
          "ruli auth login\n" +
          `ruli app token create ${app} --create`,
      },
      {
        title: "GitHub repository settings",
        where: "Settings → Secrets and variables → Actions",
        code: `Variable  REGULIK_URL           ${url}\n` +
          "Secret    REGULIK_DEPLOY_TOKEN  <token from the previous step>",
      },
      {
        title: "Your app",
        where: "After the first deployment",
        code: `curl https://${app}.${applicationsDomain}/_platform/health`,
      },
    ],
  };
}
