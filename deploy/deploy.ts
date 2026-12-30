import { spawnSync } from "node:child_process";
import { confirm } from "./confirm.ts";

const { RULI_BINARY, REGULIK_URL: base, REGULIK_DEPLOY_TOKEN: token } =
  process.env;

if (!RULI_BINARY) throw new Error("Missing ruli binary");
if (!token || !base || !base.startsWith("https://")) {
  throw new Error("Provide the HTTPS Control URL and a deploy token");
}

const cli = spawnSync(RULI_BINARY, ["deploy", "--json"], {
  encoding: "utf8",
  stdio: ["ignore", "pipe", "inherit"],
});

const result = await confirm(cli, base, token);
console.log("Applied", result.releaseId, "revision", result.revision);
