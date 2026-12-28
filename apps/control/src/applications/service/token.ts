import { createHash, randomBytes } from "node:crypto";
import * as v from "valibot";
import {
  type Application,
  type DeployToken,
  deployToken,
} from "../../../../../packages/contracts/application.ts";
import { describe } from "../domain/application.ts";
import { type TokenHash, tokenHash } from "../domain/credential.ts";
import type { ApplicationTransaction } from "./repository.ts";

function digest(token: DeployToken): TokenHash {
  return v.parse(tokenHash, createHash("sha512").update(token).digest("hex"));
}

function issueToken(tx: ApplicationTransaction, row: Application) {
  const token = v.parse(deployToken, randomBytes(64).toString("base64url"));
  const application = describe(tx.saveToken(row, digest(token)));

  return { application, token };
}

export { digest, issueToken };
